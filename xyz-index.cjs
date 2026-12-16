// SPDX-License-Identifier: GPL-2.0-or-later
'use strict';

const fs = require('node:fs/promises');
const STEP = /(?:^|[\s,;])(?:i|(?:md[\s_-]*)?step)(?:[\s_-]+number)?\s*(?:=|:)?\s*(\d+)\b/i;
const BLOCK = 512 * 1024;

// Index byte offsets, not UTF-16 string indices. Both operations close the file
// even if the user closes a window, the source is malformed, or a read fails.
const liveOffsets=new WeakMap();
async function build(file,{live=false,previous}={}) {
  const fd = await fs.open(file, 'r');
  const starts = [], ends = [], steps = [], warnings = [], segments = [];
  let original;
  try {
    original = await fd.stat();
    if (!original.isFile()) throw Error('请选择 XYZ 文件。');
    const buf = Buffer.allocUnsafe(BLOCK);
    let cursor = 0, start = 0, frameStart, step, count, remaining = 0;
    const prev=previous&&liveOffsets.get(previous);
    if(live&&prev?.file===file&&prev.original.ino===original.ino&&prev.original.dev===original.dev&&
       prev.original.birthtimeMs===original.birthtimeMs&&original.size>prev.original.size){
      // Append-only CP2K stream. Re-read any incomplete final frame from its start.
      for(const n of prev.starts)starts.push(n);
      for(const n of prev.ends)ends.push(n);
      for(const n of previous.steps)steps.push(n);
      for(const v of previous.segments)segments.push({...v});
      cursor=start=ends.at(-1)||0;
    }
    let comment = false, lineNo = 0, carry = null;

    function consume(line, end) {
      lineNo++;
      if (remaining) {
        // Load only the requested frame into CPData for full coordinate decoding.
        let i = 0;
        while (i < line.length && line[i] <= 32) i++;
        if (i === line.length) throw Error('XYZ 第 '+lineNo+' 行为空，帧内原子记录不完整。');
        if (--remaining === 0) {
          if (segments.at(-1)?.atoms !== count)
            segments.push({firstFrame: starts.length+1, atoms: count, frames: 0});
          segments.at(-1).frames++;
          starts.push(frameStart); ends.push(end); steps.push(step);
        }
      } else if (comment) {
        const match = STEP.exec(line.toString('utf8'));
        step = match && Number.isSafeInteger(+match[1]) ? +match[1] : null;
        comment = false; remaining = count;
      } else {
        const header = line.toString('utf8').trim();
        if (header) {
          if (!/^\d+$/.test(header) || !Number.isSafeInteger(+header) || +header < 1)
            throw Error('XYZ 第 '+lineNo+' 行需要有效原子数。');
          count = Number(header); frameStart = start; comment = true;
        }
      }
      start = end;
    }

    while (cursor < original.size) {
      const {bytesRead} = await fd.read(buf, 0, Math.min(buf.length,original.size-cursor), cursor);
      if (!bytesRead) throw Error('索引过程中源文件被截断，请重新打开。');
      const chunk = buf.subarray(0,bytesRead);
      let from = 0;
      for (;;) {
        const nl = chunk.indexOf(10,from);
        if (nl < 0) break;
        let line = chunk.subarray(from,nl);
        if (carry) { line = Buffer.concat([carry,line]); carry = null; }
        consume(line,cursor+nl+1);
        from = nl+1;
      }
      if (from < bytesRead) {
        const tail = chunk.subarray(from);
        carry = carry ? Buffer.concat([carry,tail]) : Buffer.from(tail);
        if (carry.length > 4*1024*1024) throw Error('XYZ 单行超过 4 MiB，请检查换行符与文件格式。');
      }
      cursor += bytesRead;
    }
    if (carry&&!live) consume(carry,cursor);
    if (!starts.length&&live)return null;
    if (!starts.length) throw Error('XYZ 没有完整帧，请检查原子数、注释与坐标行。');
    if (comment || remaining) warnings.push('文件末尾有一帧尚未写完，只显示已完整记录的帧。');
    if (segments.length > 1) warnings.push('不同帧的原子数有变化。每帧单独读取，跨段原子编号独立。');
  } finally {
    await fd.close();
  }

  async function read(i) {
    if (!Number.isInteger(i) || i < 0 || i >= starts.length) throw RangeError('XYZ 帧号超出索引范围。');
    const current = await fs.open(file,'r');
    try {
      const st = await current.stat();
      if (st.ino !== original.ino || st.dev !== original.dev || st.size < original.size ||
        (st.size === original.size && st.mtimeMs !== original.mtimeMs))
        throw Error('XYZ 源文件已替换或修改，请重新打开以刷新索引。');
      const frame = Buffer.allocUnsafe(ends[i]-starts[i]);
      let pos = 0;
      while (pos < frame.length) {
        const {bytesRead} = await current.read(frame,pos,frame.length-pos,starts[i]+pos);
        if (!bytesRead) throw Error('XYZ 帧读取不完整，请重新打开。');
        pos += bytesRead;
      }
      return frame.toString('utf8').replace(/^\uFEFF/,'');
    } finally {
      await current.close();
    }
  }

  const index={frames:starts.length,atoms:segments[0].atoms,steps,segments,warnings,read,size:original.size};
  if(live)liveOffsets.set(index,{starts,ends,original,file});
  return index;
}

module.exports = {build};

