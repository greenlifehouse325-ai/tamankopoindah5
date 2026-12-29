// Encode the continuous 24 fps Cycles flight. Run from the repository root.
// --sample N writes a local preview only. --gallery rebuilds the tour stills.
import { spawnSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import sharp from 'sharp';

const base = '.astro/site-tests/flora/elara-film';
const dir = base + '/flight';
const target = 'frontend/public/media/elara';
const score = 'assets/model/Elara-audio/Elara-Senja.wav';
const sample = process.argv.indexOf('--sample');
const frames = sample < 0 ? 432 : Number(process.argv[sample+1]);
const fps = 24;
const duration = frames / fps;
const master = sample < 0 ? 'assets/model/Elara-Senja.mp4' : dir + '/sample-' + frames + '.mp4';
const frame = i => dir + '/render-' + String(i).padStart(4,'0') + '.png';
sharp.concurrency(2);

function run(...args) {
  const result = spawnSync('ffmpeg', ['-loglevel','error','-xerror','-y','-filter_threads','2', ...args], {stdio:'inherit'});
  if (result.status !== 0) throw result.error || new Error('Encoding failed: ' + result.status);
}

if (process.argv.includes('--gallery')) {
  for (const room of ['keluarga','makan','kamar']) {
    await sharp(base + '/elara-' + room + '.png').resize(1200,900).webp({quality:91})
      .toFile('frontend/public/images/elara-' + room + '.1200.webp');
  }
  process.exit(0);
}

if (!Number.isInteger(frames) || frames < 24 || frames > 432) throw new Error('Expected 24 to 432 frames');
for (let k = 0; k < frames; k++) {
  const {width, height} = await sharp(frame(k)).metadata();
  if (width !== 1920 || height !== 1080) throw new Error('Unexpected frame resolution at ' + k);
}
const fade = sample < 0 ? 18 : 6;
run('-threads','2','-framerate',String(fps),'-start_number','0','-i',dir+'/render-%04d.png','-i',score,
    '-map','0:v:0','-map','1:a:0',
    '-vf','format=yuv444p,hqdn3d=0.55:0.45:1.25:0.95,fade=t=in:n=10,fade=t=out:s='+(frames-fade-1)+':n='+fade+',format=yuv420p',
    '-c:v','libx264','-crf','16','-preset',sample<0?'slow':'fast','-threads',sample<0?'5':'2',
    '-profile:v','high','-movflags','+faststart','-c:a','aac','-b:a','192k',
    '-af','loudnorm=I=-18:TP=-2:LRA=7,afade=t=out:st='+(duration-.5)+':d=0.5','-ar','48000',
    '-metadata','title=Elara | Gardenville, Taman Kopo Indah V',
    '-metadata','comment=Visualisasi arsitektur 3D','-t',String(duration),master);

if (sample < 0) {
  run('-threads','3','-i',master,'-vf','scale=1280:720:flags=lanczos','-c:v','libx264',
      '-crf','20','-maxrate','4M','-bufsize','8M','-preset','medium','-threads','4',
      '-pix_fmt','yuv420p','-c:a','copy','-movflags','+faststart',dir+'/mobile.mp4');
  await sharp(frame(21)).webp({quality:92}).toFile(target+'.webp');
  await sharp(frame(21)).resize(960).webp({quality:88}).toFile(target+'-mobile.webp');
  copyFileSync(dir+'/mobile.mp4',target+'-mobile.mp4');
  copyFileSync(master,target+'.mp4');
}
console.log(master, duration + 's, ' + frames + ' frames');
