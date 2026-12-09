use bytemuck::{Pod, Zeroable};
use std::sync::Mutex;

use crate::gpu::{read_buffer, GpuContext};

#[repr(C)]
#[derive(Clone, Copy, Pod, Zeroable)]
struct GifUni {
  count: u32,
  pal_len: u32,
  _p0: u32,
  _p1: u32,
}

struct ScratchBuf {
  buf: wgpu::Buffer,
  cap: u64,
}

#[derive(Default)]
struct GifScratch {
  uni: Option<ScratchBuf>,
  in_u32: Option<ScratchBuf>,
  pal_u32: Option<ScratchBuf>,
  out_u32: Option<ScratchBuf>,
  stg_u32: Option<ScratchBuf>,
}

static GIF_SCRATCH: Mutex<Option<GifScratch>> = Mutex::new(None);

pub fn reset_scratch() {
  if let Ok(mut g) = GIF_SCRATCH.lock() {
    *g = None;
  }
}

fn ensure_buf<'a>(
  slot: &'a mut Option<ScratchBuf>,
  device: &wgpu::Device,
  min_bytes: u64,
  usage: wgpu::BufferUsages,
  label: &str,
) -> &'a wgpu::Buffer {
  let need = min_bytes.max(16).next_multiple_of(16);
  if slot.as_ref().is_none_or(|b| b.cap < need) {
    let cap = need.next_power_of_two().max(256);
    let buf = device.create_buffer(&wgpu::BufferDescriptor {
      label: Some(label),
      size: cap,
      usage,
      mapped_at_creation: false,
    });
    *slot = Some(ScratchBuf { buf, cap });
  }
  &slot.as_ref().unwrap().buf
}

/// Open-addressed RGB24 frequency counter preserving exact first-seen insertion order.
struct OrderedColorCounts {
  keys: Vec<u32>,
  vals: Vec<u32>,
  order: Vec<u32>,
  mask: usize,
}

impl OrderedColorCounts {
  fn new() -> Self {
    let cap = 4096;
    Self {
      keys: vec![u32::MAX; cap],
      vals: vec![0; cap],
      order: Vec::with_capacity(1024),
      mask: cap - 1,
    }
  }

  fn grow(&mut self) {
    let new_cap = self.keys.len() * 2;
    let new_mask = new_cap - 1;
    let mut nkeys = vec![u32::MAX; new_cap];
    let mut nvals = vec![0u32; new_cap];
    for i in 0..self.keys.len() {
      let k = self.keys[i];
      if k != u32::MAX {
        let mut h = (k.wrapping_mul(0x9e37_79b1) as usize) & new_mask;
        while nkeys[h] != u32::MAX {
          h = (h + 1) & new_mask;
        }
        nkeys[h] = k;
        nvals[h] = self.vals[i];
      }
    }
    self.keys = nkeys;
    self.vals = nvals;
    self.mask = new_mask;
  }

  #[inline]
  fn add(&mut self, rgb24: u32, n: u32) {
    if n == 0 {
      return;
    }
    if (self.order.len() + 1) * 2 >= self.keys.len() {
      self.grow();
    }
    let mut h = (rgb24.wrapping_mul(0x9e37_79b1) as usize) & self.mask;
    loop {
      let cur = self.keys[h];
      if cur == rgb24 {
        self.vals[h] += n;
        return;
      }
      if cur == u32::MAX {
        self.keys[h] = rgb24;
        self.vals[h] = n;
        self.order.push(rgb24);
        return;
      }
      h = (h + 1) & self.mask;
    }
  }

  #[inline]
  fn get(&self, rgb24: u32) -> u32 {
    let mut h = (rgb24.wrapping_mul(0x9e37_79b1) as usize) & self.mask;
    loop {
      let cur = self.keys[h];
      if cur == rgb24 {
        return self.vals[h];
      }
      if cur == u32::MAX {
        return 0;
      }
      h = (h + 1) & self.mask;
    }
  }
}

#[inline]
fn ch(c: u32, k: usize) -> i32 {
  ((c >> (16 - 8 * k)) & 255) as i32
}

struct CutBox {
  cs: Vec<u32>,
  s: f64,
  axis: usize,
}

fn make_box(cs: Vec<u32>, counts: &OrderedColorCounts) -> CutBox {
  if cs.len() < 2 {
    return CutBox { cs, s: 0.0, axis: 0 };
  }
  let mut best = 0i32;
  let mut axis = 0usize;
  for k in 0..3 {
    let mut lo = 255i32;
    let mut hi = 0i32;
    for &c in &cs {
      let v = ch(c, k);
      if v < lo {
        lo = v;
      }
      if v > hi {
        hi = v;
      }
    }
    if hi - lo > best {
      best = hi - lo;
      axis = k;
    }
  }
  let mut wsum = 0.0f64;
  for &c in &cs {
    wsum += (counts.get(c) as f64).sqrt();
  }
  CutBox {
    cs,
    s: (best as f64) * wsum.sqrt(),
    axis,
  }
}

fn gpu_kmeans_assign(
  ctx: &GpuContext,
  sc: &mut GifScratch,
  colors: &[u32],
  pal: &[u32],
) -> Result<Vec<u32>, String> {
  let n = colors.len() as u32;
  let uni = GifUni {
    count: n,
    pal_len: pal.len() as u32,
    _p0: 0,
    _p1: 0,
  };
  let ro = wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST;
  let rw = wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC;
  let stg = wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST;

  let uni_buf = ensure_buf(
    &mut sc.uni,
    &ctx.device,
    std::mem::size_of::<GifUni>() as u64,
    wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
    "gif-uni",
  );
  let in_bytes = (colors.len() * 4) as u64;
  let in_buf = ensure_buf(&mut sc.in_u32, &ctx.device, in_bytes, ro, "gif-in");
  let pal_buf = ensure_buf(&mut sc.pal_u32, &ctx.device, 256 * 4, ro, "gif-pal");
  let out_buf = ensure_buf(&mut sc.out_u32, &ctx.device, in_bytes, rw, "gif-out");
  let stg_buf = ensure_buf(&mut sc.stg_u32, &ctx.device, in_bytes, stg, "gif-stg");

  ctx.queue.write_buffer(uni_buf, 0, bytemuck::bytes_of(&uni));
  ctx.queue.write_buffer(in_buf, 0, bytemuck::cast_slice(colors));
  ctx.queue.write_buffer(pal_buf, 0, bytemuck::cast_slice(pal));

  let bg = ctx.device.create_bind_group(&wgpu::BindGroupDescriptor {
    label: Some("gif-km-bg"),
    layout: &ctx.passes_pipes.gif_kmeans_assign.get_bind_group_layout(0),
    entries: &[
      wgpu::BindGroupEntry { binding: 0, resource: uni_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 1, resource: in_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 2, resource: pal_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 3, resource: out_buf.as_entire_binding() },
    ],
  });

  let total_wg = n.div_ceil(256);
  let wg_x = total_wg.min(32768);
  let wg_y = total_wg.div_ceil(wg_x);

  let mut enc = ctx.device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
    label: Some("gif-km-enc"),
  });
  {
    let mut pass = enc.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("gif-km-pass"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&ctx.passes_pipes.gif_kmeans_assign);
    pass.set_bind_group(0, &bg, &[]);
    pass.dispatch_workgroups(wg_x, wg_y, 1);
  }
  enc.copy_buffer_to_buffer(out_buf, 0, stg_buf, 0, in_bytes);
  ctx.queue.submit(Some(enc.finish()));
  read_buffer::<u32>(&ctx.device, stg_buf, colors.len())
}

fn gpu_index_frame(
  ctx: &GpuContext,
  sc: &mut GifScratch,
  rgba: &[u32],
  pal: &[u32],
  upload_pal: bool,
) -> Result<Vec<u8>, String> {
  let n = rgba.len() as u32;
  let words = rgba.len().div_ceil(4);
  let uni = GifUni {
    count: n,
    pal_len: pal.len() as u32,
    _p0: 0,
    _p1: 0,
  };
  let ro = wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_DST;
  let rw = wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC;
  let stg = wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST;

  let uni_buf = ensure_buf(
    &mut sc.uni,
    &ctx.device,
    std::mem::size_of::<GifUni>() as u64,
    wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
    "gif-uni",
  );
  let in_bytes = (rgba.len() * 4) as u64;
  let out_bytes = (words * 4) as u64;
  let in_buf = ensure_buf(&mut sc.in_u32, &ctx.device, in_bytes, ro, "gif-in");
  let pal_buf = ensure_buf(&mut sc.pal_u32, &ctx.device, 256 * 4, ro, "gif-pal");
  let out_buf = ensure_buf(&mut sc.out_u32, &ctx.device, out_bytes, rw, "gif-out");
  let stg_buf = ensure_buf(&mut sc.stg_u32, &ctx.device, out_bytes, stg, "gif-stg");

  ctx.queue.write_buffer(uni_buf, 0, bytemuck::bytes_of(&uni));
  ctx.queue.write_buffer(in_buf, 0, bytemuck::cast_slice(rgba));
  if upload_pal && !pal.is_empty() {
    ctx.queue.write_buffer(pal_buf, 0, bytemuck::cast_slice(pal));
  }

  let bg = ctx.device.create_bind_group(&wgpu::BindGroupDescriptor {
    label: Some("gif-idx-bg"),
    layout: &ctx.passes_pipes.gif_index_frame.get_bind_group_layout(0),
    entries: &[
      wgpu::BindGroupEntry { binding: 0, resource: uni_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 1, resource: in_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 2, resource: pal_buf.as_entire_binding() },
      wgpu::BindGroupEntry { binding: 3, resource: out_buf.as_entire_binding() },
    ],
  });

  let total_wg = (words as u32).div_ceil(256);
  let wg_x = total_wg.min(32768);
  let wg_y = total_wg.div_ceil(wg_x);

  let mut enc = ctx.device.create_command_encoder(&wgpu::CommandEncoderDescriptor {
    label: Some("gif-idx-enc"),
  });
  {
    let mut pass = enc.begin_compute_pass(&wgpu::ComputePassDescriptor {
      label: Some("gif-idx-pass"),
      timestamp_writes: None,
    });
    pass.set_pipeline(&ctx.passes_pipes.gif_index_frame);
    pass.set_bind_group(0, &bg, &[]);
    pass.dispatch_workgroups(wg_x, wg_y, 1);
  }
  enc.copy_buffer_to_buffer(out_buf, 0, stg_buf, 0, out_bytes);
  ctx.queue.submit(Some(enc.finish()));
  let packed: Vec<u32> = read_buffer(&ctx.device, stg_buf, words)?;
  let bytes: &[u8] = bytemuck::cast_slice(&packed);
  Ok(bytes[..rgba.len()].to_vec())
}

fn median_cut_gpu(
  ctx: &GpuContext,
  sc: &mut GifScratch,
  counts: &OrderedColorCounts,
  room: usize,
) -> Result<Vec<u32>, String> {
  let mut boxes = vec![make_box(counts.order.clone(), counts)];
  while boxes.len() < room {
    let mut pick: Option<usize> = None;
    let mut score = 0.0f64;
    for (i, b) in boxes.iter().enumerate() {
      if b.s > score {
        score = b.s;
        pick = Some(i);
      }
    }
    let Some(pi) = pick else { break };
    let mut b = boxes.remove(pi);
    let axis = b.axis;
    b.cs.sort_by_key(|&c| ch(c, axis));
    let mut total = 0.0f64;
    for &c in &b.cs {
      total += (counts.get(c) as f64).sqrt();
    }
    let mut acc = 0.0f64;
    let mut cut = 1usize;
    for i in 0..(b.cs.len() - 1) {
      acc += (counts.get(b.cs[i]) as f64).sqrt();
      if acc >= total / 2.0 {
        cut = i + 1;
        break;
      }
    }
    let right = b.cs.split_off(cut);
    let left = b.cs;
    boxes.insert(pi, make_box(right, counts));
    boxes.insert(pi, make_box(left, counts));
  }

  let mut pal: Vec<u32> = boxes
    .iter()
    .map(|b| {
      let mut r = 0.0f64;
      let mut g = 0.0f64;
      let mut bl = 0.0f64;
      let mut wsum = 0.0f64;
      for &c in &b.cs {
        let x = (counts.get(c) as f64).sqrt();
        r += (ch(c, 0) as f64) * x;
        g += (ch(c, 1) as f64) * x;
        bl += (ch(c, 2) as f64) * x;
        wsum += x;
      }
      (((r / wsum + 0.5).floor() as u32) << 16)
        | (((g / wsum + 0.5).floor() as u32) << 8)
        | ((bl / wsum + 0.5).floor() as u32)
    })
    .collect();

  let m = counts.order.len();
  let p_len = pal.len();
  let mut cw = Vec::with_capacity(m);
  for &c in &counts.order {
    cw.push(counts.get(c) as f64);
  }
  let mut sr = vec![0.0f64; p_len];
  let mut sg = vec![0.0f64; p_len];
  let mut sb = vec![0.0f64; p_len];
  let mut sw = vec![0.0f64; p_len];

  for _pass in 0..4 {
    sr.fill(0.0);
    sg.fill(0.0);
    sb.fill(0.0);
    sw.fill(0.0);
    if m >= 4096 {
      let assign = gpu_kmeans_assign(ctx, sc, &counts.order, &pal)?;
      for j in 0..m {
        let best = assign[j] as usize;
        let c = counts.order[j];
        let w = cw[j];
        sr[best] += (((c >> 16) & 255) as f64) * w;
        sg[best] += (((c >> 8) & 255) as f64) * w;
        sb[best] += ((c & 255) as f64) * w;
        sw[best] += w;
      }
    } else {
      let pr: Vec<i32> = pal.iter().map(|&c| ((c >> 16) & 255) as i32).collect();
      let pg: Vec<i32> = pal.iter().map(|&c| ((c >> 8) & 255) as i32).collect();
      let pb: Vec<i32> = pal.iter().map(|&c| (c & 255) as i32).collect();
      for j in 0..m {
        let c = counts.order[j];
        let r = ((c >> 16) & 255) as i32;
        let g = ((c >> 8) & 255) as i32;
        let b = (c & 255) as i32;
        let mut best = 0usize;
        let mut bd = 1_000_000_000i32;
        for i in 0..p_len {
          let dg = pg[i] - g;
          let d0 = 4 * dg * dg;
          if d0 >= bd {
            continue;
          }
          let dr = pr[i] - r;
          let d1 = d0 + 2 * dr * dr;
          if d1 >= bd {
            continue;
          }
          let db = pb[i] - b;
          let d = d1 + 3 * db * db;
          if d < bd {
            bd = d;
            best = i;
          }
        }
        let w = cw[j];
        sr[best] += (r as f64) * w;
        sg[best] += (g as f64) * w;
        sb[best] += (b as f64) * w;
        sw[best] += w;
      }
    }
    for i in 0..p_len {
      if sw[i] > 0.0 {
        pal[i] = (((sr[i] / sw[i] + 0.5).floor() as u32) << 16)
          | (((sg[i] / sw[i] + 0.5).floor() as u32) << 8)
          | ((sb[i] / sw[i] + 0.5).floor() as u32);
      }
    }
  }
  Ok(pal)
}

fn lzw_sub_blocks(
  index: &[u8],
  min_size: u8,
  table: &mut [u16],
  used: &mut Vec<usize>,
  out: &mut Vec<u8>,
) {
  let clear = 1u32 << min_size;
  let eoi = clear + 1;
  let mut size = (min_size as u32) + 1;
  let mut next = eoi + 1;
  used.clear();

  let mut sub_pos = out.len();
  out.push(0); // placeholder for first sub-block length
  let mut sub_len: u8 = 0;
  let mut cur = clear;
  let mut shift = size;
  while shift >= 8 {
    out.push((cur & 255) as u8);
    cur >>= 8;
    shift -= 8;
    sub_len += 1;
  }

  let mut code = index[0] as u32;
  for &kb in &index[1..] {
    let k = kb as u32;
    let key = ((code << 8) | k) as usize;
    let hit = table[key];
    if hit != 0 {
      code = hit as u32;
      continue;
    }
    cur |= code << shift;
    shift += size;
    while shift >= 8 {
      if sub_len == 255 {
        out[sub_pos] = 255;
        sub_pos = out.len();
        out.push(0);
        sub_len = 0;
      }
      out.push((cur & 255) as u8);
      cur >>= 8;
      shift -= 8;
      sub_len += 1;
    }
    if next == 4096 {
      cur |= clear << shift;
      shift += size;
      while shift >= 8 {
        if sub_len == 255 {
          out[sub_pos] = 255;
          sub_pos = out.len();
          out.push(0);
          sub_len = 0;
        }
        out.push((cur & 255) as u8);
        cur >>= 8;
        shift -= 8;
        sub_len += 1;
      }
      for &u in used.iter() {
        table[u] = 0;
      }
      used.clear();
      size = (min_size as u32) + 1;
      next = eoi + 1;
    } else {
      if next >= (1u32 << size) {
        size += 1;
      }
      table[key] = next as u16;
      next += 1;
      used.push(key);
    }
    code = k;
  }

  cur |= code << shift;
  shift += size;
  while shift >= 8 {
    if sub_len == 255 {
      out[sub_pos] = 255;
      sub_pos = out.len();
      out.push(0);
      sub_len = 0;
    }
    out.push((cur & 255) as u8);
    cur >>= 8;
    shift -= 8;
    sub_len += 1;
  }

  cur |= eoi << shift;
  shift += size;
  while shift >= 8 {
    if sub_len == 255 {
      out[sub_pos] = 255;
      sub_pos = out.len();
      out.push(0);
      sub_len = 0;
    }
    out.push((cur & 255) as u8);
    cur >>= 8;
    shift -= 8;
    sub_len += 1;
  }
  if shift > 0 {
    if sub_len == 255 {
      out[sub_pos] = 255;
      sub_pos = out.len();
      out.push(0);
      sub_len = 0;
    }
    out.push((cur & 255) as u8);
    sub_len += 1;
  }
  out[sub_pos] = sub_len;
  out.push(0); // block terminator
  for &u in used.iter() {
    table[u] = 0;
  }
  used.clear();
}

pub struct EncodedGif {
  pub bytes: Vec<u8>,
  pub palette: Vec<u32>,
  pub unique: u32,
}

pub fn run_encode_gif_gpu(
  ctx: &GpuContext,
  frames: &[&[u32]],
  widths: &[u32],
  heights: &[u32],
  ms_in: &[f64],
  scale: u32,
  opt_palette: Option<&[u32]>,
) -> Result<EncodedGif, String> {
  if frames.is_empty() {
    return Err("gif needs at least one frame".to_string());
  }
  let s = scale.max(1) as usize;

  // Step 1: exact scan (dedup consecutive identical frames + ordered RGB24 counts)
  let mut rw = 0usize;
  let mut rh = 0usize;
  let mut min_w = usize::MAX;
  let mut min_h = usize::MAX;
  let mut transparent = false;
  let mut counts = OrderedColorCounts::new();
  let mut unique_indices: Vec<usize> = Vec::with_capacity(frames.len());
  let mut ms_unique: Vec<f64> = Vec::with_capacity(frames.len());

  let mut prev_idx: Option<usize> = None;
  let mut a: u32 = u32::MAX;
  let mut na: u32 = 0;
  let mut b: u32 = u32::MAX;
  let mut nb: u32 = 0;
  let need_counts = opt_palette.is_none();

  for fi in 0..frames.len() {
    let d = frames[fi];
    let fw = widths[fi] as usize;
    let fh = heights[fi] as usize;
    if d.len() < fw * fh {
      return Err("gif: frame pixel slice smaller than w*h".to_string());
    }
    let same = if let Some(pi) = prev_idx {
      widths[pi] as usize == fw && heights[pi] as usize == fh && frames[pi][..fw * fh] == d[..fw * fh]
    } else {
      false
    };
    if same {
      if let Some(last) = ms_unique.last_mut() {
        *last += ms_in[fi];
      }
      continue;
    }
    prev_idx = Some(fi);
    unique_indices.push(fi);
    ms_unique.push(ms_in[fi]);
    rw = rw.max(fw);
    rh = rh.max(fh);
    min_w = min_w.min(fw);
    min_h = min_h.min(fh);

    if need_counts {
      for &c in &d[..fw * fh] {
        if c == b {
          nb += 1;
        } else if c == a {
          na += 1;
        } else if (c & 255) == 0 {
          transparent = true;
        } else {
          if a != u32::MAX {
            counts.add(a >> 8, na);
          }
          a = b;
          na = nb;
          b = c;
          nb = 1;
        }
      }
    } else if !transparent {
      for &c in &d[..fw * fh] {
        if (c & 255) == 0 {
          transparent = true;
          break;
        }
      }
    }
  }
  if need_counts {
    if a != u32::MAX {
      counts.add(a >> 8, na);
    }
    if b != u32::MAX {
      counts.add(b >> 8, nb);
    }
  }
  transparent = transparent || min_w < rw || min_h < rh;

  let mut guard = GIF_SCRATCH.lock().map_err(|_| "gif scratch poisoned".to_string())?;
  let sc = guard.get_or_insert_with(GifScratch::default);

  // Step 2: Palette (exact match to gif.ts:41)
  let room = 255usize;
  let pal: Vec<u32> = if let Some(op) = opt_palette {
    op.to_vec()
  } else if counts.order.len() <= room {
    counts.order.clone()
  } else {
    median_cut_gpu(ctx, sc, &counts, room)?
  };

  let w = rw * s;
  let h = rh * s;
  let mut bits = 1u32;
  while (1usize << bits) < (pal.len() + 1) {
    bits += 1;
  }
  let gct_entries = 1usize << bits;
  let gct_size = gct_entries * 3;

  let mut out = Vec::with_capacity(64 + gct_size + rw * rh);
  // Header + Logical Screen Descriptor
  out.extend_from_slice(&[
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61,
    (w & 255) as u8, ((w >> 8) & 255) as u8,
    (h & 255) as u8, ((h >> 8) & 255) as u8,
    (0x80 | 0x70 | (bits - 1)) as u8, 0, 0,
  ]);
  // Global Color Table (index 0 = transparent 0x000000, 1.. = pal)
  out.extend_from_slice(&[0, 0, 0]);
  for i in 1..gct_entries {
    let c = pal.get(i - 1).copied().unwrap_or(0);
    out.push(((c >> 16) & 255) as u8);
    out.push(((c >> 8) & 255) as u8);
    out.push((c & 255) as u8);
  }
  // NETSCAPE2.0 looping extension
  out.extend_from_slice(&[
    0x21, 0xff, 11, 0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
    3, 1, 0, 0, 0,
  ]);

  let min_size = bits.max(2) as u8;
  let mut table = vec![0u16; 4096 * 256];
  let mut used = Vec::with_capacity(4096);
  let mut prev: Option<Vec<u8>> = None;
  let mut due = 0.0f64;
  let mut padded_rgba: Vec<u32> = Vec::new();
  let mut part_buf: Vec<u8> = Vec::new();

  for (k, &fi) in unique_indices.iter().enumerate() {
    due += ms_unique[k] / 10.0;
    let cs = ((due + 0.5).floor() as i32).max(2) as u16;
    due = (due - (cs as f64)).clamp(-0.5, 0.5);

    let fw0 = widths[fi] as usize;
    let fh0 = heights[fi] as usize;
    let src_rgba: &[u32] = if fw0 == rw && fh0 == rh {
      &frames[fi][..rw * rh]
    } else {
      padded_rgba.clear();
      padded_rgba.resize(rw * rh, 0);
      for y in 0..fh0 {
        let dst_off = y * rw;
        let src_off = y * fw0;
        padded_rgba[dst_off..dst_off + fw0].copy_from_slice(&frames[fi][src_off..src_off + fw0]);
      }
      &padded_rgba
    };

    let idx = gpu_index_frame(ctx, sc, src_rgba, &pal, k == 0)?;

    let (mut x0, mut y0, mut x1, mut y1) = (0usize, 0usize, rw - 1, rh - 1);
    if !transparent {
      if let Some(ref pv) = prev {
        x0 = rw;
        y0 = rh;
        let mut x1i: i32 = -1;
        let mut y1i: i32 = -1;
        for y in 0..rh {
          let row = y * rw;
          for x in 0..rw {
            if idx[row + x] != pv[row + x] {
              if x < x0 { x0 = x; }
              if (x as i32) > x1i { x1i = x as i32; }
              if y < y0 { y0 = y; }
              if (y as i32) > y1i { y1i = y as i32; }
            }
          }
        }
        if x1i < 0 {
          x0 = 0;
          y0 = 0;
          x1 = 0;
          y1 = 0;
        } else {
          x1 = x1i as usize;
          y1 = y1i as usize;
        }
      }
    }

    let rfw = x1 - x0 + 1;
    let rfh = y1 - y0 + 1;
    let fw = rfw * s;
    let fh = rfh * s;

    let part_slice: &[u8] = if s == 1 && (transparent || prev.is_none()) {
      &idx
    } else {
      part_buf.clear();
      part_buf.resize(fw * fh, 0);
      if s == 1 {
        let pv = prev.as_ref().unwrap();
        for y in y0..=y1 {
          let p_row = (y - y0) * fw;
          let s_row = y * rw;
          for x in x0..=x1 {
            let v = idx[s_row + x];
            part_buf[p_row + (x - x0)] = if v == pv[s_row + x] { 0 } else { v };
          }
        }
      } else {
        for y in y0..=y1 {
          let base_row = (y - y0) * s * fw;
          let s_row = y * rw;
          for x in x0..=x1 {
            let v = if !transparent {
              if let Some(ref pv) = prev {
                if idx[s_row + x] == pv[s_row + x] { 0 } else { idx[s_row + x] }
              } else {
                idx[s_row + x]
              }
            } else {
              idx[s_row + x]
            };
            if v == 0 {
              continue;
            }
            let bx = base_row + (x - x0) * s;
            for sx in 0..s {
              part_buf[bx + sx] = v;
            }
          }
          for sy in 1..s {
            let dst = base_row + sy * fw;
            part_buf.copy_within(base_row..base_row + fw, dst);
          }
        }
      }
      &part_buf
    };

    let sx = x0 * s;
    let sy = y0 * s;
    let disposal = if transparent { 2u8 } else { 1u8 };
    let trans_flag = u8::from(transparent || prev.is_some());
    out.extend_from_slice(&[
      0x21, 0xf9, 4, (disposal << 2) | trans_flag,
      (cs & 255) as u8, ((cs >> 8) & 255) as u8, 0, 0,
      0x2c,
      (sx & 255) as u8, ((sx >> 8) & 255) as u8,
      (sy & 255) as u8, ((sy >> 8) & 255) as u8,
      (fw & 255) as u8, ((fw >> 8) & 255) as u8,
      (fh & 255) as u8, ((fh >> 8) & 255) as u8,
      0, min_size,
    ]);
    lzw_sub_blocks(part_slice, min_size, &mut table, &mut used, &mut out);
    prev = Some(idx);
  }

  out.push(0x3b);
  Ok(EncodedGif {
    bytes: out,
    palette: pal,
    unique: unique_indices.len() as u32,
  })
}
