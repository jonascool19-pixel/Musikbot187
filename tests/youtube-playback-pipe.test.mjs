import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Player,ffmpegArgs,isYouTubeTokenProviderUnavailable,isYouTubeAudioFormatUnavailable} from '../backend/src/player.js';
import {youtubeAuthenticationArgs,youtubeClientStrategies,youtubePotProviderArgs,youtubeRuntimeArgs} from '../backend/src/media.js';
import {youtubePlaybackPipeArgs} from '../backend/src/audio/youtube-client.js';
import {classifyYouTubeAudioFailure} from '../backend/src/youtube-access.js';

test('direct playback keeps its FFmpeg path and Spotify can fall back to the downloader',async()=>{
  const mediaSource=await fs.readFile(new URL('../backend/src/audio/source-resolver.js',import.meta.url),'utf8');
  const playerSource=await fs.readFile(new URL('../backend/src/player.js',import.meta.url),'utf8');
  assert.match(mediaSource,/const resolved=await resolveYouTubeAudio\(url,signal,\{preferredClient:item\._youtubePlaybackClient\}\);[\s\S]*applyResolvedPlayback\(item,resolved\);[\s\S]*return resolved\.url/);
  assert.doesNotMatch(mediaSource,/youtubePlaybackPipeArgs|--downloader','ffmpeg|'-o','-'/);
  assert.match(playerSource,/return spawn\('ffmpeg',ffmpegArgs\(input,resumeSeconds,live,item\?\.playbackHeaders\)/);
  assert.match(playerSource,/playbackProtocol===youtubePipeProtocol/);
  assert.match(mediaSource,/resolveYouTubePipe/);
  const url='https://www.youtube.com/watch?v=Su5WWz-x7B0';
  assert.deepEqual(youtubePlaybackPipeArgs(url).slice(-5),['-f','bestaudio','-o','-',url]);
});

test('direct signed media playback forwards exact yt-dlp headers and keeps precise input seeking',()=>{
  const input='https://rr1---sn-test.googlevideo.com/videoplayback?id=test',args=ffmpegArgs(input,83.625,false,{'User-Agent':'yt-dlp exact',Referer:'https://www.youtube.com/','X-Goog-Visitor-Id':'visitor'});
  assert.deepEqual(args.slice(args.indexOf('-i'),args.indexOf('-i')+2),['-i',input]);
  assert.deepEqual(args.slice(args.indexOf('-ss'),args.indexOf('-ss')+2),['-ss','83.625']);
  assert.ok(args.indexOf('-ss')<args.indexOf('-i'));
  for(const flag of ['-reconnect','-reconnect_streamed','-reconnect_on_network_error','-reconnect_on_http_error','-rw_timeout'])assert.ok(args.includes(flag));
  assert.equal(args[args.indexOf('-user_agent')+1],'yt-dlp exact');
  const headers=args[args.indexOf('-headers')+1];
  assert.match(headers,/Referer: https:\/\/www\.youtube\.com\/\r\n/);
  assert.match(headers,/X-Goog-Visitor-Id: visitor\r\n/);
  assert.equal(args.includes('pipe:0'),false);
});

test('yt-dlp bgutil transport outage wins over the misleading only-images audio error',()=>{
  const logs='WARNING: [youtube] [pot:bgutil:http] Error reaching GET https://token.example.invalid/token (caused by TransportError)\nWARNING: Only images are available for download. use --list-formats to see them\nERROR: [youtube] t0l6DFWM1IA: Requested format is not available';
  const provider=classifyYouTubeAudioFailure(logs);
  assert.equal(provider?.code,'YOUTUBE_TOKEN_PROVIDER_UNAVAILABLE');
  assert.equal(isYouTubeTokenProviderUnavailable(provider),true);
  assert.equal(isYouTubeAudioFormatUnavailable(provider),false);
  assert.match(provider.message,/bgutil/);
  assert.doesNotMatch(provider.message,/https?:\/\//);
  const unavailable=classifyYouTubeAudioFailure('WARNING: Only images are available for download\nERROR: Requested format is not available');
  assert.equal(unavailable?.code,'YOUTUBE_AUDIO_FORMAT_UNAVAILABLE');
  assert.equal(isYouTubeAudioFormatUnavailable(unavailable),true);
  assert.equal(classifyYouTubeAudioFailure('ordinary normal stderr'),null);
});

test('provider failure retains Spotify identity and queue and never blacklists the matched video',()=>{
  const logs=[],p=new Player({musicDir:'.',diagnostic:(level,source,message)=>logs.push({level,source,message})});
  const item={id:'spotify:token-outage-test',source:'spotify',title:'GPF – ALORS ON FUCK',catalogDuration:110,duration:110,playbackVideoId:'abcdefghijk',playbackMatch:{id:'abcdefghijk',title:'GPF – ALORS ON FUCK'}};
  p.current=item;p.queue=[{id:'next-spotify-track',source:'spotify',title:'Nächster Song'}];p.generation=7;
  const fault=classifyYouTubeAudioFailure('WARNING: [youtube] [pot:bgutil:http] Error reaching GET (caused by TransportError)\nERROR: Requested format is not available');
  p.finish(7,1,fault,0,item,null);
  assert.equal(p.current,item);
  assert.equal(p.reconnecting,true);
  assert.equal(item.playbackVideoId,'abcdefghijk');
  assert.equal(item._spotifyRejectedPlaybackIds,undefined);
  assert.equal(p.queue.length,1);
  assert.ok(logs.some(entry=>/nächsten Variante/.test(entry.message)));
  clearTimeout(p.retryTimer);
});

test('a no-audio Spotify video is rejected only after bounded resolution retries',()=>{
  const p=new Player({musicDir:'.',diagnostic(){}}),item={id:'spotify:bad-video-test',source:'spotify',title:'ReCombined – Hammer Down',catalogDuration:147,duration:148,playbackVideoId:'abcdefghijk',playbackMatch:{id:'abcdefghijk',title:'ReCombined - Hammer Down'}};
  p.current=item;p.generation=5;p.queue=[{id:'next-song',source:'spotify',title:'Nächster Titel'}];
  const failure=classifyYouTubeAudioFailure('WARNING: Only images are available\nERROR: Requested format is not available');
  p.finish(5,1,failure,0,item,null);clearTimeout(p.retryTimer);
  p.finish(5,1,failure,1,item,null);clearTimeout(p.retryTimer);
  p.finish(5,1,failure,2,item,null);
  assert.equal(item.playbackVideoId,undefined);
  assert.deepEqual(item._spotifyRejectedPlaybackIds,['abcdefghijk']);
  assert.equal(item.duration,147);
  clearTimeout(p.retryTimer);
});

test('YouTube resolution uses fast client fallbacks, short request pacing and optional cookies',()=>{
  assert.deepEqual(youtubeRuntimeArgs.slice(-2),['--sleep-requests','0.25']);
  assert.ok(youtubeClientStrategies.some(strategy=>strategy.includes('youtube:player_client=mweb')));
  assert.ok(youtubeClientStrategies.some(strategy=>strategy.includes('youtube:player_client=web_embedded')));
  assert.ok(youtubeClientStrategies.find(strategy=>strategy.includes('youtube:player_client=mweb')).includes(youtubePotProviderArgs));
  const previousCookies=process.env.YOUTUBE_COOKIES_FILE,previousAgent=process.env.YOUTUBE_USER_AGENT;
  try{
    process.env.YOUTUBE_COOKIES_FILE='/etc/yt-dlp/cookies.txt';
    process.env.YOUTUBE_USER_AGENT='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/153.0.0.0 Safari/537.36';
    assert.deepEqual(youtubeAuthenticationArgs(),['--cookies','/etc/yt-dlp/cookies.txt','--user-agent',process.env.YOUTUBE_USER_AGENT]);
  }finally{
    if(previousCookies===undefined)delete process.env.YOUTUBE_COOKIES_FILE;else process.env.YOUTUBE_COOKIES_FILE=previousCookies;
    if(previousAgent===undefined)delete process.env.YOUTUBE_USER_AGENT;else process.env.YOUTUBE_USER_AGENT=previousAgent;
  }
});

test('direct YouTube playback reuses the process that supplied metadata and audio',async()=>{
  const {resolvePlaybackInput}=await import('../backend/src/audio/source-resolver.js');
  const item={id:'vnDsvoH_kPk',source:'youtube'};
  let opened=0,killed=0;
  const child={kill(){killed++}};
  const options={openSpotifyAudio:async url=>{
    opened++;
    return {id:item.id,title:'PRIMAL',duration:184,url,protocol:'yt-dlp-pipe',client:'yt-dlp-pipe',child};
  }};
  const prepared=await resolvePlaybackInput(item,'.',{...options,prepareOnly:true});
  assert.equal(opened,0);
  assert.match(prepared,/vnDsvoH_kPk/);
  const result=await resolvePlaybackInput(item,'.',options);
  assert.equal(result.child,child);
  assert.equal(opened,1);
  assert.equal(killed,0);
  await assert.rejects(resolvePlaybackInput(item,'.',{openSpotifyAudio:async()=>({
    id:'wrong',title:'Wrong video',child
  })}),/abweichende Videodaten/);
  assert.equal(killed,1);
});
