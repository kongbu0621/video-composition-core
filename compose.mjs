import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, linkSync, readFileSync, statSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

function ensure(condition, message) {
  if (!condition) throw new Error(message)
}

function file(path) {
  ensure(typeof path === 'string' && path.length > 0 && statSync(path).isFile(), 'expected a local file')
  return resolve(path)
}

function run(bin, args) {
  return execFileSync(bin, args, { encoding: 'utf8', timeout: 240_000, stdio: ['ignore', 'pipe', 'pipe'] })
}

function probe(name, count = false) {
  return JSON.parse(run('ffprobe', ['-v', 'error', ...(count ? ['-count_frames'] : []),
    '-show_streams', '-of', 'json', name])).streams
}

function checkSubtitles(path, seconds) {
  const stamp = s => {
    ensure(/^\d{2}:[0-5]\d:[0-5]\d,\d{3}$/.test(s), 'invalid SRT timestamp')
    const [hour, min, sec, ms] = s.split(/[:,]/).map(Number)
    return ((hour * 60 + min) * 60 + sec) * 1000 + ms
  }
  const blocks = readFileSync(path, 'utf8').trim().replaceAll('\r\n', '\n').split(/\n{2,}/)
  let previous = 0
  for (const block of blocks) {
    const [id, timing, ...lines] = block.split('\n')
    ensure(/^\d+$/.test(id) && timing && lines.some(s => s.trim()), 'invalid SRT block')
    const interval = timing.split(' --> ')
    ensure(interval.length === 2, 'invalid SRT interval')
    const [start, end] = interval.map(stamp)
    ensure(start >= previous && end > start, 'unordered SRT interval')
    ensure(end <= seconds * 1000 + 1e-7, 'track overrun')
    previous = end
  }
}

function verify(temp, { totalFrames, width, height, fps, subtitles }) {
  const seconds = totalFrames / fps
  const streams = probe(temp, true)
  const v = streams.find(s => s.codec_type === 'video')
  const a = streams.find(s => s.codec_type === 'audio')
  ensure(v && +v.nb_read_frames === totalFrames && v.width === width && v.height === height &&
    Math.abs(+v.duration - seconds) < 0.0001, 'output video mismatch')
  ensure(a && Math.abs(+a.duration - seconds) < 0.04, 'output audio mismatch')
  ensure(streams.every(s => Number.isFinite(+s.duration) && +s.duration - seconds < 0.04), 'track overrun')
  if (subtitles) ensure(streams.some(s => s.codec_type === 'subtitle' && +s.nb_read_frames > 0), 'empty subtitles')
  run('ffmpeg', ['-nostdin', '-v', 'error', '-xerror', '-i', temp, '-map', '0:v', '-map', '0:a', '-f', 'null', '-'])
  return { frames: +v.nb_read_frames, seconds: +v.duration, tracks: streams.map(x => x.codec_name) }
}

// Local trusted inputs. One picture track, one mixed audio track and optional soft subtitles.
export function compose(plan, destination) {
  const { fps, width, height, totalFrames, shots, audio, subtitles } = plan
  const out = resolve(destination)
  ensure(!existsSync(out), 'destination exists')
  ensure(out.endsWith('.mp4'), 'expected .mp4 output')
  ensure([width, height].every(n => Number.isSafeInteger(n) && n > 0 && n % 2 === 0 && n <= 8192), 'invalid dimensions')
  ensure(Number.isInteger(fps) && fps > 0 && fps <= 120 &&
    Number.isSafeInteger(totalFrames) && totalFrames > 0, 'invalid timing')
  ensure(Array.isArray(shots) && shots.length > 0 && shots.length <= 32, 'expected 1 to 32 shots')

  const args = ['-nostdin', '-v', 'error', '-xerror', '-n', '-filter_complex_threads', '1']
  const filters = []
  let cursor = 0
  for (const [i, shot] of shots.entries()) {
    const { startFrame, frameCount, kind } = shot
    ensure(startFrame === cursor, 'gap or overlap')
    ensure(Number.isSafeInteger(frameCount) && frameCount > 0 && frameCount <= totalFrames - cursor, 'invalid shot duration')
    cursor += frameCount
    ensure(kind === 'still' || kind === 'video', 'unknown shot kind')
    const src = file(shot.source)
    if (kind === 'still') args.push('-loop', '1', '-framerate', String(fps))
    args.push('-i', src)
    filters.push('[' + i + ':v:0]fps=' + fps + ',trim=end_frame=' + frameCount +
      ',setpts=PTS-STARTPTS,scale=' + width + ':' + height + ':force_original_aspect_ratio=decrease,' +
      'pad=' + width + ':' + height + ':(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p[v' + i + ']')
  }
  ensure(cursor === totalFrames, 'picture length mismatch')
  const wav = file(audio)
  const sound = probe(wav).find(x => x.codec_type === 'audio')
  ensure(sound && sound.codec_name === 'pcm_s16le' && Number.isFinite(+sound.duration), 'expected a timed PCM s16le track')
  ensure(Math.abs(+sound.duration - totalFrames / fps) < 0.00001, 'audio length mismatch')
  args.push('-i', wav)
  const n = shots.length
  filters.push(shots.map((_, i) => '[v' + i + ']').join('') + 'concat=n=' + n + ':v=1:a=0[vout]')
  if (subtitles !== undefined) {
    const srt = file(subtitles)
    checkSubtitles(srt, totalFrames / fps)
    args.push('-f', 'srt', '-i', srt)
  }
  args.push('-filter_complex', filters.join(';'), '-map', '[vout]', '-map', n + ':a:0')
  if (subtitles) args.push('-map', (n + 1) + ':s:0', '-c:s', 'mov_text')
  const dir = mkdtempSync(join(dirname(out), '.compose-'))
  try {
    const temp = join(dir, 'out.mp4')
    run('ffmpeg', [...args, '-map_metadata', '-1', '-c:v', 'libx264', '-preset', 'veryfast', '-threads', '2',
      '-crf', '19', '-r', String(fps), '-fps_mode', 'cfr', '-c:a', 'aac', '-movflags', '+faststart', temp])
    const result = verify(temp, plan)
    linkSync(temp, out)
    return result
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [input, out] = process.argv.slice(2)
  ensure(input && out, 'node compose.mjs plan.json result.mp4')
  console.log(compose(JSON.parse(readFileSync(input, 'utf8')), out))
}
