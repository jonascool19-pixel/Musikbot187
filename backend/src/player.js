import {EventEmitter} from 'node:events';
import {spawn} from 'node:child_process';
import {isSpotifyMatchUnavailableError,isSpotifySourceTemporarilyUnavailableError,rejectSpotifyPlaybackMatch,resolveInput} from './media.js';
import {isYouTubeAccessBlocked,isYouTubeAgeRestricted,youtubeAccessPauseMs,youtubeAccessMaxPauseMs} from './youtube-access.js';
import {PcmJitterBuffer,pcmBytesPerSecond,pcmFrameBytes,pcmSampleRate} from './pcm-buffer.js';
import {EqualPowerCrossfade,chooseCrossfadeMs,crossfadePrepareLeadMs,crossfadeReserveMs,defaultCrossfadeMs,fallbackFadeInMs,manualTransitionMs,pcmBytesForMs} from './crossfade.js';
import {forgetPlaybackSource,rememberPlaybackSource,reusablePlaybackSource} from './audio/source-session.js';
import {playbackRecoveryPlan} from './audio/recovery-policy.js';
import {isYouTubeSearchTemporarilyUnavailable,youtubePipeProtocol} from './audio/youtube-client.js';
import {createYouTubePlaybackPipeline,openYouTubePlaybackPipeline} from './audio/youtube-playback-pipe.js';
export const queueLimit=500;
export const playbackDrainDelays=Object.freeze({local:300,youtube:1500,spotify:2000});
export const onDemandEndToleranceSeconds=12;
export const prematureEndRetryLimit=6;
export const prematureEndRetryDelays=Object.freeze([1000,2000,3000,5000,8000,12000]);
export const playbackPcmBufferBytes=Object.freeze({local:Math.round(pcmBytesPerSecond*0.25),youtube:Math.round(pcmBytesPerSecond*0.75),spotify:pcmBytesPerSecond,radio:Math.round(pcmBytesPerSecond*1.5)});
export const playbackPcmRebufferBytes=Object.freeze({local:Math.round(pcmBytesPerSecond*0.75),youtube:Math.round(pcmBytesPerSecond*1.5),spotify:pcmBytesPerSecond*2,radio:pcmBytesPerSecond*3});
export const playbackPcmMaxBytes=pcmBytesPerSecond*30;
export const playbackPcmResumeBytes=pcmBytesPerSecond*25;
export const bufferedRecoveryMinBytes=pcmBytesPerSecond*4;
export const bufferedRecoveryReadyBytes=pcmBytesPerSecond*2;
export const bufferedRecoveryAttemptLimit=3;
export const bufferedRecoveryFadeOutMs=1800;
export const onlinePrefetchDelayMs=250;
const spotifyCrossfadePrepareLeadMs=24_000;
export const youtubeClientRetryDelayMs=250;
export const youtubePlaybackClients=Object.freeze(['mweb','web_safari','web_embedded']);
export const nextYouTubePlaybackClient=client=>youtubePlaybackClients[youtubePlaybackClients.indexOf(String(client||'mweb'))+1]||'';
export const playbackLoudnessTargetLufs=-16;
export const playbackLoudnessRangeLu=11;
export const playbackTruePeakDb=-1.5;
export const playbackLoudnessFilter=`loudnorm=I=${playbackLoudnessTargetLufs}:LRA=${playbackLoudnessRangeLu}:TP=${playbackTruePeakDb}`;
export const safePlaybackMessage=value=>String(value?.message||value||'').replace(/https?:\/\/[^\s<>"']+/gi,'[Medienadresse ausgeblendet]');
export function scalePcm16le(buffer,volume){const level=Math.max(0,Math.min(100,Number(volume)))/100;if(level===1)return buffer;const output=Buffer.allocUnsafe(buffer.length);let i=0;for(;i+1<buffer.length;i+=2){const sample=Math.round(buffer.readInt16LE(i)*level);output.writeInt16LE(Math.max(-32768,Math.min(32767,sample)),i);}if(i<buffer.length)output[i]=buffer[i];return output;}
function scalePcm16leInPlace(buffer,level){for(let offset=0;offset+1<buffer.length;offset+=2){const sample=Math.round(buffer.readInt16LE(offset)*level);buffer.writeInt16LE(Math.max(-32768,Math.min(32767,sample)),offset)}return buffer;}
export class PcmVolumeScaler{
  constructor(volume=100,{rampMs=60,sampleRate=48000,channels=2}={}){this.rampSamples=Math.max(1,Math.round(sampleRate*channels*rampMs/1000));this.current=this.target=Math.max(0,Math.min(100,Number(volume)))/100;this.remaining=0;this.carry=null;}
  setVolume(volume){const target=Math.max(0,Math.min(100,Number(volume)))/100;if(target===this.current&&this.remaining===0){this.target=target;return}this.target=target;this.remaining=this.rampSamples;}
  resetFrame(){this.carry=null;}
  align(buffer){let pcm=buffer;if(this.carry!==null){pcm=Buffer.allocUnsafe(buffer.length+1);pcm[0]=this.carry;buffer.copy(pcm,1);this.carry=null}if(pcm.length%2){this.carry=pcm[pcm.length-1];pcm=pcm.subarray(0,pcm.length-1)}return pcm;}
  process(buffer){buffer=this.align(buffer);if(!buffer.length)return buffer;if(this.remaining===0){if(this.current===1)return buffer;if(this.current===0){buffer.fill(0);return buffer}return scalePcm16leInPlace(buffer,this.current)}for(let offset=0;offset<buffer.length;offset+=2){if(this.remaining>0){this.current+=(this.target-this.current)/this.remaining;this.remaining--;if(this.remaining===0)this.current=this.target}const sample=Math.round(buffer.readInt16LE(offset)*this.current);buffer.writeInt16LE(Math.max(-32768,Math.min(32767,sample)),offset)}return buffer;}
}
export function isYouTubeTokenProviderUnavailable(error){return error?.code==='YOUTUBE_TOKEN_PROVIDER_UNAVAILABLE'||/pot:bgutil/i.test(String(error?.message||error||''))&&/transporterror|error reaching|unreachable|connection refused/i.test(String(error?.message||error||''));}
export function isYouTubeAudioFormatUnavailable(error){return error?.code==='YOUTUBE_AUDIO_FORMAT_UNAVAILABLE'||/only images are available|requested format is not available|no audio formats found/i.test(String(error?.message||error||''));}
export function isTransientPlaybackError(error){return /(?:network|timed?\s*out|timeout|zeitüberschreitung|connection|connect|econn|enotfound|eai_again|temporary|temporarily|name resolution|remote end closed|end of file|input\/output error|http error (?:403|408|425|429|5\d\d)|server returned (?:403|408|425|429|5\d\d))/i.test(String(error||''));}
export function isPersistentNetworkLoss(error){return /(?:econn(?:reset|refused|aborted)|enotfound|eai_again|temporary failure in name resolution|network is unreachable|no route to host)/i.test(String(error||''));}
export function isUnexplainedOnlineFfmpegExit(track,code,error){return Number(code)===255&&!String(error||'').trim()&&['youtube','spotify','radio'].includes(track?.source);}
export function ffmpegArgs(input,resumeSeconds=0,live=false,httpHeaders={}){const args=['-nostdin','-hide_banner','-loglevel','warning'],network=/^https?:/.test(input);if(network){args.push('-reconnect','1','-reconnect_streamed','1','-reconnect_on_network_error','1','-reconnect_on_http_error',live?'403,408,425,429,5xx':'408,425,429,5xx','-reconnect_delay_max','5','-rw_timeout','10000000','-thread_queue_size','8192');if(live)args.push('-reconnect_at_eof','1','-fflags','+genpts+discardcorrupt');const entries=Object.entries(httpHeaders||{}),userAgent=entries.find(([name])=>/^user-agent$/i.test(name))?.[1],headers=entries.filter(([name])=>!/^user-agent$/i.test(name)).map(([name,value])=>`${name}: ${value}\r\n`).join('');if(userAgent)args.push('-user_agent',String(userAgent));if(headers)args.push('-headers',headers);}const seekSeconds=Math.max(0,Number(resumeSeconds)||0);if(seekSeconds>=1)args.push('-ss',String(Math.round(seekSeconds*1000)/1000));args.push('-i',input,'-vn');if(!live)args.push('-af',playbackLoudnessFilter);args.push('-ar','48000','-ac','2','-f','s16le','pipe:1');return args;}
function ffmpegPipeArgs(position){
  const args=ffmpegArgs('pipe:0',0,false);
  if(position>=1)args.splice(args.indexOf('-vn'),0,'-ss',String(Math.round(position*1000)/1000));
  return args;
}
function spotifyAudioOptions(resumeSeconds){
  return (url,signal,{deadline})=>openYouTubePlaybackPipeline(url,resumeSeconds,{signal,deadline,decoderArgs:ffmpegPipeArgs});
}
export function spawnPlaybackChild(item,input,resumeSeconds=0,live=false){
  if(item?.playbackProtocol===youtubePipeProtocol){
    return createYouTubePlaybackPipeline(input,resumeSeconds,{decoderArgs:ffmpegPipeArgs});
  }
  return spawn('ffmpeg',ffmpegArgs(input,resumeSeconds,live,item?.playbackHeaders),{stdio:['ignore','pipe','pipe']});
}
export function isPlayback403Error(error){return /(?:http error 403|server returned 403|403 forbidden)/i.test(String(error?.message||error||''));}
export function canBufferRecoverStream(item,error,bufferedBytes){return ['youtube','spotify'].includes(item?.source)&&isPlayback403Error(error)&&Number(bufferedBytes)>=bufferedRecoveryMinBytes;}
export function bufferedRecoveryResumeSeconds(positionSeconds,bufferedBytes){return Math.max(0,Number(positionSeconds)||0)+Math.max(0,Number(bufferedBytes)||0)/pcmBytesPerSecond;}
function collectRecoveryPcm(child,targetBytes=bufferedRecoveryReadyBytes){return new Promise((resolve,reject)=>{let chunks=[],bytes=0,errors='',settled=false;const cleanup=()=>{child.stdout?.off?.('data',onData);child.stderr?.off?.('data',onStderr);child.off?.('error',onError);child.off?.('close',onClose)},finish=(callback,value)=>{if(settled)return;settled=true;cleanup();callback(value)},snapshot=ended=>({child,initialPcm:Buffer.concat(chunks,bytes),initialErrors:errors,ended});const onData=buffer=>{const value=Buffer.from(buffer);chunks.push(value);bytes+=value.length;if(bytes>=targetBytes){child.stdout?.pause?.();finish(resolve,snapshot(false))}},onStderr=buffer=>errors=(errors+buffer.toString()).slice(-8192),onError=error=>finish(reject,error),onClose=code=>{if(Number(code)===0&&bytes>0)return finish(resolve,snapshot(true));finish(reject,child.playbackError||new Error(errors||`FFmpeg exit ${code}`))};child.stdout?.on?.('data',onData);child.stderr?.on?.('data',onStderr);child.on?.('error',onError);child.on?.('close',onClose)});}

const resolutionKey=item=>String(item?.id||item?.url||item?.path||`${item?.source||''}:${item?.title||''}`);
function shuffledPlaylist(items,avoidFirst=''){
  const list=items.map(item=>structuredClone(item));
  for(let index=list.length-1;index>0;index--){const target=Math.floor(Math.random()*(index+1));[list[index],list[target]]=[list[target],list[index]];}
  if(list.length>1&&avoidFirst&&resolutionKey(list[0])===avoidFirst){const replacement=list.findIndex((item,index)=>index>0&&resolutionKey(item)!==avoidFirst);if(replacement>0)[list[0],list[replacement]]=[list[replacement],list[0]];}
  return list;
}
export class Player extends EventEmitter{
  constructor({musicDir,diagnostic,resolve=resolveInput}){super();this.resolveInput=resolve;this.musicDir=musicDir;this.diagnostic=diagnostic;this.queue=[];this.current=null;this.volume=75;this.volumeScaler=new PcmVolumeScaler(this.volume);this.transitionScaler=new PcmVolumeScaler(100,{rampMs:manualTransitionMs/2});this.mode='queue';this.playlistPlayback=null;this.paused=false;this.generation=0;this.process=null;this.pcmBuffer=null;this.resolver=null;this.recoveryProcess=null;this.prepared=null;this.prepareTimer=null;this.crossfadeDeck=null;this.crossfadeAttempt=null;this.crossfade=null;this.skipTimer=null;this.pendingSkip=null;this.nextFadeInMs=0;this.retries=[1000,2500,5000,10000,20000,30000];this.retryTimer=null;this.drainTimer=null;this.drainComplete=null;this.drainUntil=null;this.drainRemainingMs=0;this.drainDelays={...playbackDrainDelays};this.reconnecting=false;this.retryAt=null;this.startedAt=null;this.elapsedSeconds=0;this.bufferingStartedAt=null;this.bufferUnderruns=0;}
  report(level,source,message){try{this.diagnostic?.(level,source,safePlaybackMessage(message))?.catch?.(()=>{});}catch{}}
  position(){return this.elapsedSeconds+(this.startedAt&&!this.paused?(Date.now()-this.startedAt)/1000:0);}
  state(){const playlistPlayback=this.playlistPlayback?{playlistId:this.playlistPlayback.playlistId,playlistName:this.playlistPlayback.playlistName,repeat:this.playlistPlayback.repeat,shuffle:this.playlistPlayback.shuffle}:null,buffering=Boolean(this.pcmBuffer?.buffering&&!this.paused);return {current:this.current,queue:this.queue,volume:this.volume,mode:this.mode,playlistPlayback,paused:this.paused,playing:Boolean(this.process||this.drainTimer)&&!this.paused&&!buffering,buffering,resolving:Boolean(this.resolver),reconnecting:this.reconnecting,retryAt:this.retryAt,crossfading:Boolean(this.crossfade),positionSeconds:Math.floor(this.position()),playbackId:this.current?this.generation:null};}
  snapshot(){return structuredClone({version:1,current:this.current,queue:this.queue,volume:this.volume,mode:this.mode,playlistPlayback:this.playlistPlayback,positionSeconds:Math.floor(this.position()),savedAt:new Date().toISOString()});}
  restore(snapshot){if(!snapshot||snapshot.version!==1)return false;const current=snapshot.current&&typeof snapshot.current==='object'?snapshot.current:null,queue=Array.isArray(snapshot.queue)?snapshot.queue.filter(Boolean).slice(0,queueLimit):[],savedPlaylist=snapshot.playlistPlayback,playlistItems=Array.isArray(savedPlaylist?.items)?savedPlaylist.items.filter(Boolean).slice(0,queueLimit):[];this.volume=Number.isFinite(Number(snapshot.volume))?Math.max(0,Math.min(100,Number(snapshot.volume))):this.volume;this.volumeScaler=new PcmVolumeScaler(this.volume);this.transitionScaler=new PcmVolumeScaler(100,{rampMs:manualTransitionMs/2});this.mode=['queue','repeat','shuffle'].includes(snapshot.mode)?snapshot.mode:'queue';this.playlistPlayback=playlistItems.length?{playlistId:String(savedPlaylist.playlistId||''),playlistName:String(savedPlaylist.playlistName||'Playlist').slice(0,80),repeat:Boolean(savedPlaylist.repeat),shuffle:Boolean(savedPlaylist.shuffle),items:structuredClone(playlistItems),lastKey:String(savedPlaylist.lastKey||'')}:null;this.queue=queue;if(!current){this.emit('state',this.state());return false;}const selectedMode=this.mode;this.mode='queue';this.queue.unshift(current);this.next(0,Math.max(0,Number(snapshot.positionSeconds)||0));this.mode=selectedMode;return true;}
  upcomingCandidate(){if(!this.queue.length)return null;if(this.mode!=='shuffle')return this.queue[0];for(const key of[this.crossfadeDeck?.key,this.prepared?.key].filter(Boolean)){const found=this.queue.find(item=>resolutionKey(item)===key);if(found)return found}return this.queue[Math.floor(Math.random()*this.queue.length)];}
  takeUpcoming(key){const index=this.queue.findIndex(item=>resolutionKey(item)===key);return index>=0?this.queue.splice(index,1)[0]:null;}
  add(items,{now=false,first=false}={}){const list=(Array.isArray(items)?items:[items]).filter(Boolean);if(this.queue.length+list.length>queueLimit)throw new Error(`Warteschlangen-Limit von ${queueLimit} Titeln überschritten`);this.playlistPlayback=null;if(now){this.abortCrossfade(true);this.cancelPrepared();this.queue.unshift(...list);this.skip('play-now')}else{if(first){if(!this.crossfade)this.destroyCrossfadeDeck();this.cancelPrepared();this.queue.unshift(...list);this.mode='queue'}else this.queue.push(...list);if(!this.current)this.next()}this.prepareUpcoming();this.emit('state',this.state());}
  playlistCycle(){if(!this.playlistPlayback)return [];const session=this.playlistPlayback,list=session.shuffle?shuffledPlaylist(session.items,session.lastKey):session.items.map(item=>structuredClone(item));session.lastKey=resolutionKey(list.at(-1));return list;}
  startPlaylist(items,{playlistId='',playlistName='Playlist',repeat=false,shuffle=false}={}){const list=(Array.isArray(items)?items:[items]).filter(item=>item&&typeof item==='object');if(!list.length)throw new Error('Diese Playlist enthält keine abspielbaren Titel.');if(list.length>queueLimit)throw new Error(`Playlist-Limit von ${queueLimit} Titeln überschritten`);this.stop();this.mode='queue';this.playlistPlayback={playlistId:String(playlistId),playlistName:String(playlistName||'Playlist').slice(0,80),repeat:Boolean(repeat),shuffle:Boolean(shuffle),items:structuredClone(list),lastKey:''};this.queue=this.playlistCycle();this.next();this.prepareUpcoming();this.emit('state',this.state());return this.state();}
  remove(index){if(!Number.isInteger(index)||index<0||index>=this.queue.length)throw new Error('Ungültiger Queue-Index');if(!this.crossfade){this.destroyCrossfadeDeck();this.cancelPrepared()}this.queue.splice(index,1);this.playlistPlayback=null;this.prepareUpcoming();this.emit('state',this.state());}
  move(index,targetIndex){if(!Number.isInteger(index)||!Number.isInteger(targetIndex)||index<0||targetIndex<0||index>=this.queue.length||targetIndex>=this.queue.length)throw new Error('Ungültiger Warteschlangenplatz');if(index===targetIndex)return this.state();if(!this.crossfade){this.destroyCrossfadeDeck();this.cancelPrepared()}const [item]=this.queue.splice(index,1);this.queue.splice(targetIndex,0,item);this.mode='queue';this.playlistPlayback=null;this.prepareUpcoming();this.emit('state',this.state());return this.state();}
  clear(){this.abortCrossfade(false);this.queue=[];this.playlistPlayback=null;this.cancelPrepared();this.emit('state',this.state());}
  setVolume(v){v=Number(v);if(!Number.isFinite(v)||v<0||v>100)throw new Error('Lautstärke 0–100');this.volume=v;this.volumeScaler.setVolume(v);this.emit('state',this.state());}
  setMode(v){if(!['queue','repeat','shuffle'].includes(v))throw new Error('Ungültiger Modus');if(!this.crossfade){this.destroyCrossfadeDeck();this.cancelPrepared()}this.mode=v;this.playlistPlayback=null;this.prepareUpcoming();this.emit('state',this.state());}
  pause(){if(this.current&&!this.paused){if(this.startedAt)this.elapsedSeconds+=(Date.now()-this.startedAt)/1000;this.startedAt=null;this.pcmBuffer?.pause();this.process?.kill('SIGSTOP');if(this.drainTimer){this.drainRemainingMs=Math.max(0,this.drainUntil-Date.now());clearTimeout(this.drainTimer);this.drainTimer=null;this.drainUntil=null;}this.paused=true;this.emit('state',this.state());}}
  resume(){if(this.current&&this.paused){this.process?.kill('SIGCONT');this.paused=false;this.pcmBuffer?.resume();if(this.process&&!this.pcmBuffer?.buffering)this.startedAt=Date.now();else if(!this.process&&this.drainComplete)this.startDrain(this.drainRemainingMs,this.drainComplete);this.emit('state',this.state());}}
  clearDrain(){clearTimeout(this.drainTimer);this.drainTimer=null;this.drainComplete=null;this.drainUntil=null;this.drainRemainingMs=0;}
  startDrain(delay,complete){this.clearDrain();this.drainComplete=complete;this.drainRemainingMs=Math.max(0,Number(delay)||0);if(this.paused)return;this.drainUntil=Date.now()+this.drainRemainingMs;this.drainTimer=setTimeout(()=>{this.drainTimer=null;this.drainUntil=null;this.drainRemainingMs=0;const callback=this.drainComplete;this.drainComplete=null;callback?.();},this.drainRemainingMs);this.drainTimer.unref?.();}
  clearPcmBuffer(){this.pcmBuffer?.destroy();this.pcmBuffer=null;}
  resetTransitionScaler(volume=100,rampMs=manualTransitionMs/2){this.transitionScaler=new PcmVolumeScaler(volume,{rampMs});return this.transitionScaler;}
  cancelSkipTransition(){clearTimeout(this.skipTimer);this.skipTimer=null;this.pendingSkip=null;this.resetTransitionScaler();}
  detachDeckListeners(deck){const child=deck?.child;if(!child)return;deck.onData&&child.stdout?.off?.('data',deck.onData);deck.onStderr&&child.stderr?.off?.('data',deck.onStderr);deck.onError&&child.off?.('error',deck.onError);deck.onClose&&child.off?.('close',deck.onClose);}
  destroyCrossfadeDeck(deck=this.crossfadeDeck,{requeue=false}={}){if(!deck)return;if(requeue&&this.crossfade?.deck===deck&&deck.item&&!this.queue.some(item=>resolutionKey(item)===deck.key))this.queue.unshift(deck.item);if(this.crossfade?.deck===deck)this.crossfade=null;if(this.crossfadeDeck===deck)this.crossfadeDeck=null;deck.cancelled=true;deck.controller?.abort?.();this.detachDeckListeners(deck);deck.store?.destroy?.();if(deck.child&&!deck.closed)deck.child.kill?.('SIGKILL');}
  abortCrossfade(requeue=true){const deck=this.crossfade?.deck||this.crossfadeDeck;if(deck)this.destroyCrossfadeDeck(deck,{requeue:Boolean(this.crossfade&&requeue)});}
  stop({clear=true}={}){this.generation++;clearTimeout(this.retryTimer);this.retryTimer=null;clearTimeout(this.prepareTimer);this.prepareTimer=null;this.cancelSkipTransition();this.abortCrossfade(false);this.clearDrain();this.clearPcmBuffer();this.resolver?.abort();this.resolver=null;if(this.recoveryProcess)this.recoveryProcess.kill?.('SIGKILL');this.recoveryProcess=null;if(this.process)this.process.kill('SIGKILL');this.process=null;this.current=null;this.paused=false;this.reconnecting=false;this.retryAt=null;this.startedAt=null;this.elapsedSeconds=0;this.bufferingStartedAt=null;this.bufferUnderruns=0;this.nextFadeInMs=0;if(clear){this.queue=[];this.playlistPlayback=null;this.cancelPrepared()}this.emit('state',this.state());}
  advanceAfterSkip(){if(!this.queue.length&&this.playlistPlayback?.repeat)this.queue.push(...this.playlistCycle());else if(!this.queue.length&&this.playlistPlayback)this.playlistPlayback=null;this.nextFadeInMs=manualTransitionMs/2;this.next();this.emit('state',this.state());}
  performSkip(reason='skipped'){this.pendingSkip=null;clearTimeout(this.skipTimer);this.skipTimer=null;this.stop({clear:false});this.nextFadeInMs=manualTransitionMs/2;this.advanceAfterSkip();}
  skip(reason='skipped',{fade=true}={}){if(!this.paused&&this.skipToBufferedTrack(reason,fade))return;const track=this.current,positionSeconds=this.position();if(track)this.emit('track-end',{track:structuredClone(track),reason:String(reason||'skipped'),positionSeconds,duration:Number(track.duration)||0});if(!track){this.next();return}this.abortCrossfade(true);if(!fade||this.paused||!this.process||manualTransitionMs<=0){this.performSkip(reason);return}const key=resolutionKey(track);this.pendingSkip={key,reason:String(reason||'skipped')};this.resetTransitionScaler(100,manualTransitionMs/2).setVolume(0);this.skipTimer=setTimeout(()=>{if(this.pendingSkip?.key!==key||resolutionKey(this.current)!==key)return;this.performSkip(reason)},manualTransitionMs/2);this.skipTimer.unref?.();this.emit('state',this.state());}
  skipToBufferedTrack(reason,fade){
    const deck=this.crossfadeDeck;
    if(!this.current||!deck?.child||deck.failed||deck.store?.bufferedBytes<pcmBytesForMs(1000)||!deck.store)return false;
    const duration=fade&&!this.crossfade?manualTransitionMs:0;
    if(!this.crossfade&&!this.beginCrossfade(deck,duration))return false;
    const transition=this.crossfade;
    transition.endReason=String(reason||'skipped');
    if(!duration){this.promoteCrossfade(transition);return true;}
    return true;
  }
  seekBy(delta){const amount=Number(delta);if(!Number.isFinite(amount)||amount===0||Math.abs(amount)>300)throw new Error('Der Zeitsprung muss zwischen −300 und +300 Sekunden liegen.');if(!this.current)throw new Error('Aktuell läuft kein Titel.');if(this.current.source==='radio')throw new Error('Bei einem Live-Radiosender ist Spulen nicht möglich.');const item=this.current,duration=Math.max(0,Number(item.duration)||0),target=Math.max(0,this.position()+amount);if(duration>0&&target>=duration){this.skip('seek-end',{fade:false});return;}const resumeAt=duration>0?Math.min(target,duration):target,stayPaused=this.paused;this.cancelSkipTransition();this.abortCrossfade(true);this.generation++;clearTimeout(this.retryTimer);this.retryTimer=null;this.clearDrain();this.clearPcmBuffer();this.resolver?.abort();this.resolver=null;if(this.process)this.process.kill('SIGKILL');this.process=null;this.current=null;this.paused=false;this.reconnecting=false;this.retryAt=null;this.startedAt=null;this.elapsedSeconds=resumeAt;this.queue.unshift(item);this.next(0,resumeAt,stayPaused,true,true);}
  cancelPrepared(){clearTimeout(this.prepareTimer);this.prepareTimer=null;this.prepared?.controller.abort();this.prepared=null;}
  consumePrepared(key){if(!this.prepared||this.prepared.key!==key)return null;const prepared=this.prepared;this.prepared=null;return prepared;}
  activeAudioReserveLow(){
    const buffer=this.pcmBuffer;
    return Boolean(buffer?.startedOnce&&!buffer.ended&&buffer.bufferedBytes<pcmBytesPerSecond);
  }
  prepareUpcoming(){
    if(this.crossfade)return;
    const item=this.upcomingCandidate(),key=resolutionKey(item);
    if(!item||!key){this.cancelPrepared();return}
    if(this.current&&(this.resolver||this.pcmBuffer?.buffering))return;
    if(this.prepared?.key===key)return;
    if(item.source!=='local'&&this.activeAudioReserveLow()){
      if(!this.prepareTimer)this.scheduleUpcoming();
      return;
    }
    this.cancelPrepared();
    const controller=new AbortController(),prepared={key,controller,promise:null};
    this.prepared=prepared;
    prepared.promise=Promise.resolve().then(()=>this.resolveInput(item,this.musicDir,{signal:controller.signal,prepareOnly:['spotify','youtube'].includes(item.source)})).then(input=>({input,error:null}),error=>({input:null,error})).then(result=>{
      // Only discard a definitive failed automatic pick while another song is
      // still playing. A consumed/cancelled preparation belongs to its caller.
      if(result.error&&this.prepared===prepared&&this.current&&item.autoplay&&
        (isSpotifyMatchUnavailableError(result.error)||isYouTubeAgeRestricted(result.error))){
        const index=this.queue.indexOf(item);
        if(index>=0){
          this.queue.splice(index,1);this.prepared=null;
          this.report('warn','player',result.error);
          this.emit('state',this.state());
          this.scheduleUpcoming();
        }
      }
      return result;
    });
  }
  async openPreparedInput(item,prepared,signal=prepared.controller.signal,resumeSeconds=0){
    const result=await prepared.promise;
    if(result.error)throw result.error;
    if(item.source==='spotify'&&Array.isArray(result.input)){
      return this.resolveInput(item,this.musicDir,{signal,preparedCandidates:result.input,openSpotifyAudio:spotifyAudioOptions(resumeSeconds)});
    }
    if(item.source==='youtube'&&typeof result.input==='string'&&result.input.startsWith('https://www.youtube.com/watch?')){
      return this.resolveInput(item,this.musicDir,{signal,openSpotifyAudio:spotifyAudioOptions(resumeSeconds)});
    }
    return result.input;
  }
  scheduleUpcoming(delay=onlinePrefetchDelayMs){clearTimeout(this.prepareTimer);this.prepareTimer=null;const item=this.upcomingCandidate();if(!item)return;if(item.source==='local'||delay<=0){this.prepareUpcoming();return}this.prepareTimer=setTimeout(()=>{this.prepareTimer=null;this.prepareUpcoming()},delay);this.prepareTimer.unref?.();}
  async prepareCrossfadeDeck(generation,item,nextItem=this.upcomingCandidate()){if(generation!==this.generation||this.current!==item||this.crossfade||this.crossfadeDeck||this.paused||this.reconnecting||this.mode==='repeat'||item?.source==='radio')return;const key=resolutionKey(nextItem);if(!nextItem||!key||nextItem.source==='radio'||nextItem.source!=='local'&&this.activeAudioReserveLow())return;const priorAttempt=this.crossfadeAttempt;if(priorAttempt?.generation===generation&&priorAttempt.item===item&&priorAttempt.nextItem===nextItem)return;this.crossfadeAttempt={generation,item,nextItem};const deck={key,item:nextItem,controller:null,child:null,store:null,errors:'',failed:false,error:'',closed:false,closeCode:null,cancelled:false};this.crossfadeDeck=deck;try{let input;const prepared=nextItem.source==='spotify'?(this.prepared?.key===key?this.prepared:null):this.consumePrepared(key);if(prepared){deck.controller=nextItem.source==='spotify'?new AbortController():prepared.controller;input=await this.openPreparedInput(nextItem,prepared,deck.controller.signal)}else{deck.controller=new AbortController();input=await this.resolveInput(nextItem,this.musicDir,{signal:deck.controller.signal,openSpotifyAudio:spotifyAudioOptions(0)})}if(deck.cancelled||this.crossfadeDeck!==deck||generation!==this.generation||this.current!==item){input?.child?.kill('SIGKILL');return}rememberPlaybackSource(nextItem,input?.input??input);const child=input?.child??spawnPlaybackChild(nextItem,input,0,false),reserveBytes=Math.max(pcmBytesForMs(crossfadeReserveMs),pcmBytesForMs(defaultCrossfadeMs)),store=new PcmJitterBuffer({initialBytes:pcmFrameBytes,rebufferBytes:pcmFrameBytes,maxBytes:reserveBytes,resumeBytes:pcmBytesForMs(defaultCrossfadeMs)});store.pause();store.attach(child.stdout);deck.child=child;deck.store=store;deck.onData=buffer=>store.write(buffer);deck.onStderr=buffer=>deck.errors=(deck.errors+buffer).slice(-4000);deck.onError=error=>{deck.failed=true;deck.error=String(error?.message||error||'FFmpeg-Fehler');if(this.crossfade?.deck===deck)this.abortCrossfade(true);else if(this.crossfadeDeck===deck)this.destroyCrossfadeDeck(deck)};deck.onClose=code=>{deck.closed=true;deck.closeCode=code;if(code===0)store.end();else{deck.failed=true;deck.error=deck.errors||`FFmpeg exit ${code}`;if(this.crossfade?.deck===deck)this.abortCrossfade(true);else if(this.crossfadeDeck===deck)this.destroyCrossfadeDeck(deck)}};child.stdout.on('data',deck.onData);child.stderr.on('data',deck.onStderr);child.on('error',deck.onError);child.on('close',deck.onClose)}catch(error){if(this.crossfadeDeck===deck){deck.failed=true;deck.error=String(error?.message||error||'Folgetitel konnte nicht vorbereitet werden.');this.destroyCrossfadeDeck(deck)}}}
  beginCrossfade(deck,fadeMs){if(!deck?.store||deck.failed||this.crossfade||this.crossfadeDeck!==deck)return false;const selected=this.takeUpcoming(deck.key);if(!selected){this.destroyCrossfadeDeck(deck);return false}deck.item=selected;if(this.prepared?.key===deck.key)this.consumePrepared(deck.key);clearTimeout(this.prepareTimer);this.prepareTimer=null;this.crossfade={deck,mixer:new EqualPowerCrossfade(fadeMs),fadeMs,startedAt:Date.now(),outgoing:this.current,generation:this.generation};this.emit('state',this.state());return true;}
  maybeCrossfade(generation,item){if(generation!==this.generation||this.current!==item||this.paused||this.reconnecting||this.pendingSkip||this.mode==='repeat'||item?.source==='radio')return;const duration=Math.max(0,Number(item?.duration)||0);if(!duration)return;const remainingMs=Math.max(0,(duration-this.position())*1000);if(!remainingMs)return;if(!this.crossfade&&!this.crossfadeDeck&&remainingMs>=600){const nextItem=this.upcomingCandidate(),leadMs=nextItem?.source==='spotify'?spotifyCrossfadePrepareLeadMs:crossfadePrepareLeadMs;const bufferedForWarmup=nextItem?.source==='spotify'&&this.pcmBuffer?.bufferedBytes>=pcmBytesForMs(5000);const attempted=this.crossfadeAttempt;if(nextItem&&(attempted?.generation!==generation||attempted.item!==item||attempted.nextItem!==nextItem)&&(bufferedForWarmup||remainingMs<=defaultCrossfadeMs+leadMs))void this.prepareCrossfadeDeck(generation,item,nextItem);}const deck=this.crossfadeDeck;if(this.crossfade||!deck?.store||deck.failed||deck.closed&&deck.closeCode!==0)return;const fadeMs=chooseCrossfadeMs(remainingMs,deck.store.bufferedBytes);if(fadeMs>0)this.beginCrossfade(deck,fadeMs);}
  processFrame(buffer,generation,item,attempt,recovered){if(generation!==this.generation||this.current!==item)return 0;this.maybeCrossfade(generation,item);let output=buffer,promote=null;const fade=this.crossfade;if(fade?.generation===generation&&fade.outgoing===item){const incoming=fade.deck.store?.read(buffer.length);if(!incoming||incoming.length!==buffer.length){this.abortCrossfade(true)}else{fade.deck.store.resumeSourceIfNeeded();output=fade.mixer.process(buffer,incoming);if(fade.mixer.done)promote=fade}}output=this.transitionScaler.process(output);output=this.volumeScaler.process(output);if(output.length){this.emit('pcm',output);if(attempt>0&&!recovered.value){recovered.value=true;this.report('info','player',`${item.title||'Titel'}: Verbindung wiederhergestellt, Wiedergabe fortgesetzt.`)}}if(promote)this.promoteCrossfade(promote);return output.length;}
  async prepareBufferedRecovery(item,generation,resumeSeconds){
    const controller=new AbortController();this.resolver=controller;let lastError=null;
    try{
      for(let index=0;index<bufferedRecoveryAttemptLimit;index++){
        if(generation!==this.generation||this.current!==item){const error=new Error('Wiederherstellung wurde abgebrochen');error.name='AbortError';throw error}
        let input;
        try{input=await this.resolveInput(item,this.musicDir,{signal:controller.signal})}
        catch(error){if(error.name==='AbortError')throw error;lastError=error;continue}
        if(generation!==this.generation||this.current!==item){const error=new Error('Wiederherstellung wurde abgebrochen');error.name='AbortError';throw error}
        rememberPlaybackSource(item,input);const child=spawnPlaybackChild(item,input,resumeSeconds,false);this.recoveryProcess=child;
        try{return await collectRecoveryPcm(child)}
        catch(error){
          lastError=error;if(this.recoveryProcess===child)this.recoveryProcess=null;child.kill?.('SIGKILL');
          if(isPlayback403Error(error)){const nextClient=nextYouTubePlaybackClient(item?._youtubePlaybackClient);if(!nextClient)break;Object.defineProperty(item,'_youtubePlaybackClient',{value:nextClient,writable:true,configurable:true,enumerable:false})}
        }
      }
      throw lastError||new Error('YouTube-Quelle konnte im Hintergrund nicht wiederhergestellt werden.')
    }finally{if(this.resolver===controller)this.resolver=null}
  }
  activateChild(child,item,generation,attempt,{initialPcm=null,initialErrors='',ended=false,startPaused=false,initialTargetBytes=null}={}){
    this.process=child;this.volumeScaler.resetFrame();this.transitionScaler.resetFrame();this.startedAt=null;
    let errors=String(initialErrors||''),finished=false,jitter,recovery=null;
    const recovered={value:false};
    let terminalFailure=null;
    const finishOnce=(code,error)=>{if(finished)return;finished=true;clearTimeout(recovery?.fadeTimer);if(recovery?.ready?.child&&recovery.ready.child!==this.process)recovery.ready.child.kill?.('SIGKILL');if(this.recoveryProcess===recovery?.ready?.child)this.recoveryProcess=null;if(this.pcmBuffer===jitter)this.pcmBuffer=null;jitter?.destroy();this.finish(generation,code,error,attempt,item,child)};
    const handoffRecovery=()=>{if(finished||!recovery?.drained||!recovery.ready)return false;clearTimeout(recovery?.fadeTimer);if(generation!==this.generation||this.current!==item){recovery.ready.child.kill?.('SIGKILL');return false}finished=true;if(this.pcmBuffer===jitter)this.pcmBuffer=null;jitter?.destroy();const ready=recovery.ready;if(this.recoveryProcess===ready.child)this.recoveryProcess=null;this.elapsedSeconds=recovery.resumeSeconds;this.startedAt=null;this.bufferingStartedAt=null;this.reconnecting=false;this.retryAt=null;this.report('info','player-buffer',`${item.title||'Titel'}: 403 im Hintergrund abgefangen; gepufferte Wiedergabe wurde ohne Titelsprung an eine frische Quelle übergeben.`);this.activateChild(ready.child,item,generation,attempt+1,{initialPcm:ready.initialPcm,initialErrors:ready.initialErrors,ended:ready.ended,startPaused:this.paused,initialTargetBytes:Math.max(pcmFrameBytes,Math.min(playbackPcmBufferBytes[item.source]||playbackPcmBufferBytes.local,ready.initialPcm.length))});return true};
    const sourceBufferBytes=playbackPcmBufferBytes[item.source]||playbackPcmBufferBytes.local,sourceRebufferBytes=playbackPcmRebufferBytes[item.source]||playbackPcmRebufferBytes.local,initialBytes=Math.max(pcmFrameBytes,Math.min(sourceBufferBytes,Number(initialTargetBytes)||sourceBufferBytes));
    jitter=this.pcmBuffer=new PcmJitterBuffer({initialBytes,rebufferBytes:sourceRebufferBytes,maxBytes:playbackPcmMaxBytes,resumeBytes:playbackPcmResumeBytes,onFrame:buffer=>this.processFrame(buffer,generation,item,attempt,recovered),onBuffering:buffering=>{if(generation!==this.generation||this.current!==item)return;if(buffering){if(this.startedAt)this.elapsedSeconds+=(Date.now()-this.startedAt)/1000;this.startedAt=null;if(jitter.startedOnce&&!this.bufferingStartedAt){this.bufferingStartedAt=Date.now();this.bufferUnderruns++;this.report('warn','player-buffer',`${item.title||'Titel'}: Audioquelle hat den Wiedergabepuffer nach ${Math.floor(this.elapsedSeconds)} Sekunden geleert. Der Bot füllt vor dem Fortsetzen ${Math.round(sourceRebufferBytes/pcmBytesPerSecond)} Sekunden neu auf (Aussetzer ${this.bufferUnderruns}).`)}}else{if(this.bufferingStartedAt){const interruptedMs=Date.now()-this.bufferingStartedAt;this.bufferingStartedAt=null;this.report('info','player-buffer',`${item.title||'Titel'}: Audiopuffer nach ${(interruptedMs/1000).toFixed(1)} Sekunden wieder stabil.`)}if(!this.paused&&!this.startedAt)this.startedAt=Date.now();this.scheduleUpcoming()}this.emit('state',this.state())},onDrain:()=>{if(recovery){recovery.drained=true;if(handoffRecovery())return;if(recovery.failed)return finishOnce(recovery.code,recovery.error);if(this.startedAt)this.elapsedSeconds+=(Date.now()-this.startedAt)/1000;this.startedAt=null;this.reconnecting=true;this.emit('state',this.state());return}if(terminalFailure)finishOnce(terminalFailure.code,terminalFailure.error);
      else finishOnce(0,errors)}}).attach(child.stdout);
    const onData=buffer=>jitter.write(buffer),onStderr=buffer=>errors=(errors+buffer).slice(-4000),onError=error=>finishOnce(1,error),onClose=code=>{if(code===0){jitter.end();return}const errorText=child.playbackError||errors||`FFmpeg exit ${code}`;if(!recovery&&canBufferRecoverStream(item,errorText,jitter.bufferedBytes)){const bufferedSeconds=jitter.bufferedBytes/pcmBytesPerSecond,resumeSeconds=bufferedRecoveryResumeSeconds(this.position(),jitter.bufferedBytes);recovery={code,error:errorText,resumeSeconds,drained:false,ready:null,failed:false};this.cancelPrepared();this.report('warn','player-buffer',`${item.title||'Titel'}: HTTP 403 erkannt. ${bufferedSeconds.toFixed(1)} Sekunden Audiopuffer bleiben hörbar, während im Hintergrund eine frische Quelle vorbereitet wird.`);void this.prepareBufferedRecovery(item,generation,resumeSeconds).then(ready=>{if(finished||generation!==this.generation||this.current!==item){ready.child.kill?.('SIGKILL');if(this.recoveryProcess===ready.child)this.recoveryProcess=null;return}recovery.ready=ready;handoffRecovery()},error=>{if(finished)return;recovery.failed=true;recovery.error=String(error?.message||error||errorText);const remainingMs=jitter.bufferedBytes/pcmBytesPerSecond*1000,startFade=()=>{if(!finished&&generation===this.generation&&this.current===item)this.resetTransitionScaler(100,Math.min(bufferedRecoveryFadeOutMs,Math.max(1,remainingMs))).setVolume(0)};if(remainingMs>0){const wait=Math.max(0,remainingMs-bufferedRecoveryFadeOutMs);if(wait>0){recovery.fadeTimer=setTimeout(startFade,wait);recovery.fadeTimer.unref?.()}else startFade()}if(recovery.drained)finishOnce(code,recovery.error)});jitter.end();return}
      if(jitter.startedOnce&&jitter.bufferedBytes>0){
        terminalFailure={code,error:errorText};
        jitter.end();
        return;
      }
      finishOnce(code,errorText)};
    child.stdout.on('data',onData);child.stderr.on('data',onStderr);child.on('error',onError);child.on('close',onClose);if(initialPcm?.length)jitter.write(initialPcm);if(ended)jitter.end();if(startPaused){jitter.pause();child.kill('SIGSTOP')}else child.stdout.resume?.();this.prepareUpcoming();this.emit('state',this.state());return {jitter,finishOnce,onData,onStderr,onError,onClose};
  }
  promoteCrossfade(fade){if(this.crossfade!==fade||fade.generation!==this.generation)return;const deck=fade.deck,child=deck?.child,store=deck?.store;if(!child||!store||deck.failed){this.abortCrossfade(true);return}const outgoing=this.current,oldProcess=this.process,oldBuffer=this.pcmBuffer,positionSeconds=this.position();child.stdout.pause?.();this.detachDeckListeners(deck);const remaining=store.bufferedBytes?store.read(store.bufferedBytes):Buffer.alloc(0);store.destroy();deck.store=null;this.crossfade=null;this.crossfadeDeck=null;this.current=deck.item;this.elapsedSeconds=fade.mixer.processedFrames/pcmSampleRate;this.startedAt=null;this.bufferingStartedAt=null;this.bufferUnderruns=0;this.paused=false;this.reconnecting=false;this.retryAt=null;this.resetTransitionScaler();this.process=child;this.pcmBuffer=null;oldBuffer?.destroy?.();if(outgoing)this.emit('track-end',{track:structuredClone(outgoing),reason:fade.endReason||'completed',positionSeconds,duration:Number(outgoing.duration)||0});this.activateChild(child,deck.item,this.generation,0,{initialPcm:remaining,initialErrors:deck.errors,ended:deck.closed,startPaused:false,initialTargetBytes:remaining.length||pcmFrameBytes});if(oldProcess&&oldProcess!==child)oldProcess.kill?.('SIGKILL');this.emit('state',this.state());}
  async next(attempt=0,resumeSeconds=0,startPaused=false,exactTrack=false,reuseResolved=false){if(this.current||!this.queue.length)return;let item;if(this.mode==='shuffle'&&!exactTrack){const preferred=this.prepared?.key,index=preferred?this.queue.findIndex(entry=>resolutionKey(entry)===preferred):-1;item=index>=0?this.queue.splice(index,1)[0]:this.queue.splice(Math.floor(Math.random()*this.queue.length),1)[0]}else item=this.queue.shift();const itemKey=resolutionKey(item);this.current=item;this.paused=Boolean(startPaused);this.reconnecting=false;this.retryAt=null;this.elapsedSeconds=item.source==='radio'?0:resumeSeconds;this.startedAt=null;this.bufferingStartedAt=null;this.bufferUnderruns=0;const generation=++this.generation;let controller,input;this.emit('state',this.state());try{const prepared=this.consumePrepared(itemKey);if(prepared){controller=this.resolver=prepared.controller;input=await this.openPreparedInput(item,prepared,controller.signal,resumeSeconds)}else{this.cancelPrepared();const reusable=reuseResolved?reusablePlaybackSource(item):'';if(reusable)input=reusable;else{controller=this.resolver=new AbortController();input=await this.resolveInput(item,this.musicDir,{signal:controller.signal,openSpotifyAudio:spotifyAudioOptions(resumeSeconds)})}}if(generation!==this.generation){input?.child?.kill('SIGKILL');return}this.resolver=null;rememberPlaybackSource(item,input?.input??input);const fadeInMs=this.nextFadeInMs;this.nextFadeInMs=0;if(fadeInMs>0)this.resetTransitionScaler(0,fadeInMs).setVolume(100);else this.resetTransitionScaler();const child=input?.child??spawnPlaybackChild(item,input,item.source==='radio'?0:resumeSeconds,item.source==='radio');this.activateChild(child,item,generation,attempt,{startPaused:this.paused})}catch(error){if(error.name!=='AbortError')this.finish(generation,1,error,attempt,item,null)}}
  finish(generation,code,error,attempt,prior=this.current,child=this.process){
    if(generation!==this.generation||child&&child!==this.process)return;
    if(prior&&this.current&&resolutionKey(prior)!==resolutionKey(this.current))return;
    if(this.pendingSkip?.key&&resolutionKey(prior)===this.pendingSkip.key){
      clearTimeout(this.skipTimer);
      this.skipTimer=null;
      this.pendingSkip=null;
      this.abortCrossfade(false);
      this.process=null;
      this.resolver=null;
      this.startedAt=null;
      this.paused=false;
      this.reconnecting=false;
      this.retryAt=null;
      this.elapsedSeconds=0;
      this.bufferingStartedAt=null;
      this.bufferUnderruns=0;
      this.current=null;
      this.resetTransitionScaler();
      this.advanceAfterSkip();
      return;
    }

    this.cancelSkipTransition();

    const resumeSeconds=this.position();
    const wasPaused=this.paused;
    const knownDuration=Math.max(0,Number(prior?.duration)||0);
    const onDemandStream=['spotify','youtube'].includes(prior?.source);
    const endedTooSoon=onDemandStream&&code===0&&knownDuration>=15&&resumeSeconds<knownDuration-onDemandEndToleranceSeconds;
    if(code===0&&!endedTooSoon&&!wasPaused&&this.skipToBufferedTrack(this.crossfade?.endReason||'completed',false))return;
    this.abortCrossfade(true);
    const prematureEndExhausted=endedTooSoon&&attempt>=prematureEndRetryLimit;
    const unexplainedOnlineExit=isUnexplainedOnlineFfmpegExit(prior,code,error);
    const errorText=endedTooSoon
      ?`${prior.source==='spotify'?'Spotify':'YouTube'}-Quelle vorzeitig beendet bei ${Math.floor(resumeSeconds)} von ${Math.floor(knownDuration)} Sekunden.`
      :unexplainedOnlineExit
        ?'Online-Audioquelle wurde unerwartet beendet (FFmpeg 255).'
        :String(error?.message||error||`FFmpeg exit ${code}`);
    const accessBlocked=onDemandStream&&isYouTubeAccessBlocked(error);
    const serviceUnavailable=onDemandStream&&isYouTubeSearchTemporarilyUnavailable(error);
    const providerOutage=onDemandStream&&Boolean(code)&&isYouTubeTokenProviderUnavailable(error);
    const formatUnavailable=onDemandStream&&Boolean(code)&&isYouTubeAudioFormatUnavailable(error);
    const spotifySourceBlocked=prior?.source==='spotify'&&isSpotifySourceTemporarilyUnavailableError(error);
    const media403=onDemandStream&&Boolean(code)&&isPlayback403Error(errorText);
    const currentClient=String(prior?._youtubePlaybackClient||'mweb');
    const pipeFallback=prior?.source==='spotify'&&currentClient==='mweb'&&(media403||formatUnavailable||providerOutage);
    const startupFailure=error?.code==='YOUTUBE_AUDIO_START_FAILED';
    const nextClient=startupFailure?'mweb':pipeFallback?youtubePipeProtocol:nextYouTubePlaybackClient(currentClient===youtubePipeProtocol?'mweb':currentClient);
    const clientFallback=Boolean(nextClient)&&(media403||(startupFailure||providerOutage||formatUnavailable)&&attempt<2);
    const badAudio=Boolean(code)&&prior?.source==='spotify'&&resumeSeconds<2&&!providerOutage&&!clientFallback&&(formatUnavailable||media403);
    const alternateSource=badAudio&&attempt<(media403?4:3)&&rejectSpotifyPlaybackMatch(prior);
    const transient=Boolean(code&&(unexplainedOnlineExit||isTransientPlaybackError(errorText)));
    const sourceRetryCount=Number(prior?._spotifySourceAccessRetries||0);
    const plan=playbackRecoveryPlan({
      source:prior?.source,
      attempt,
      retryDelays:this.retries,
      prematureDelays:prematureEndRetryDelays,
      retryAfterMs:accessBlocked
        ?Math.min(youtubeAccessMaxPauseMs,Math.max(1_000,Number(error?.retryAfterMs)||youtubeAccessPauseMs))
        :Number(error?.retryAfterMs)||0,
      spotifySourceBlocked,
      spotifySourceRetryCount:sourceRetryCount,
      accessBlocked,
      serviceUnavailable,
      automaticAlternative:Boolean(prior?.autoplay&&resumeSeconds<2&&this.queue.length),
      endedTooSoon,
      prematureEndExhausted,
      alternateSource,
      clientFallback,
      transient,
      badAudio,
      providerOutage,
      media403,
      persistentNetworkLoss:isPersistentNetworkLoss(errorText)
    });

    if(code&&prior)forgetPlaybackSource(prior);
    if(plan.reason==='spotify-source'&&prior){
      Object.defineProperty(prior,'_spotifySourceAccessRetries',{
        value:sourceRetryCount+1,
        writable:true,
        configurable:true,
        enumerable:false
      });
    }
    if(clientFallback&&prior){
      Object.defineProperty(prior,'_youtubePlaybackClient',{
        value:nextClient,
        writable:true,
        configurable:true,
        enumerable:false
      });
    }

    this.process=null;
    this.resolver=null;
    this.startedAt=null;
    this.paused=false;
    this.elapsedSeconds=prior?.source==='radio'?0:resumeSeconds;

    if(plan.retry){
      this.cancelPrepared();
      this.paused=wasPaused;
      this.reconnecting=true;
      this.retryAt=Date.now()+plan.delay;
      this.current=prior;
      const title=prior?.title||'Wiedergabe';
      const message=plan.reason==='spotify-source'
        ?`${title}: Passende Quelle vorübergehend gesperrt. Titel und Warteschlange bleiben erhalten; neuer Versuch in ${Math.ceil(plan.delay/1000)} Sekunden.`
        :plan.reason==='access-pause'
          ?`${title}: YouTube-Schutzpause. Titel und Warteschlange bleiben erhalten. Neuer Versuch in ${Math.ceil(plan.delay/1000)} Sekunden.`
          :plan.reason==='service-pause'
            ?`${title}: YouTube-Suche antwortet derzeit zu langsam. Titel und Warteschlange bleiben erhalten. Neuer Versuch in ${Math.ceil(plan.delay/1000)} Sekunden.`
          :plan.reason==='alternate-source'
            ?`${title}: ${media403?'Diese YouTube-Quelle verweigert den Medienzugriff.':'YouTube-Audioformat dieser Quelle nicht verfügbar.'} Der Bot sucht eine andere passende Version desselben Spotify-Titels.`
            :plan.reason==='client-fallback'
              ?`${title}: Diese YouTube-Clientvariante liefert gerade kein Audio. Direkter Wechsel zur nächsten Variante.`
              :`${title}: Verbindung unterbrochen. Neuer Versuch in ${Math.ceil(plan.delay/1000)} Sekunden. ${errorText}`;
      this.report('warn','player',message);
      this.retryTimer=setTimeout(()=>{
        if(generation!==this.generation)return;
        this.retryTimer=null;
        this.current=null;
        this.reconnecting=false;
        this.retryAt=null;
        this.queue.unshift(prior);
        this.next(plan.nextAttempt,this.elapsedSeconds,this.paused,true);
      },plan.delay);
    }else if(prematureEndExhausted){
      this.completeTrack(generation,prior,1,`${errorText} Nach ${prematureEndRetryLimit} Wiederholungsversuchen wird der Titel übersprungen.`);
    }else if(code||!prior){
      this.completeTrack(generation,prior,code,plan.reason==='automatic-alternative'
        ?`${prior.title||'Automatischer Titel'}: Suche zu langsam. Der nächste Warteschlangentitel wird versucht.`
        :errorText,{
        expectedUnavailable:isSpotifyMatchUnavailableError(error)||isSpotifySourceTemporarilyUnavailableError(error)||isYouTubeAgeRestricted(error)||serviceUnavailable
      });
    }else{
      const delay=Math.max(0,Number(this.drainDelays[prior.source])||0);
      this.reconnecting=false;
      this.retryAt=null;
      this.startDrain(delay,()=>this.completeTrack(generation,prior,0,''));
    }
    this.emit('state',this.state());
  }
  completeTrack(generation,prior,code,errorText,{emitTrackEnd=true,expectedUnavailable=false}={}){if(generation!==this.generation)return;const positionSeconds=this.position();if(prior&&emitTrackEnd)this.emit('track-end',{track:structuredClone(prior),reason:code?'failed':'completed',positionSeconds,duration:Number(prior.duration)||0});this.clearDrain();this.current=null;this.paused=false;this.reconnecting=false;this.retryAt=null;this.elapsedSeconds=0;if(code){this.report(expectedUnavailable?'warn':'error','player',errorText);if(this.playlistPlayback&&prior){const failed=resolutionKey(prior);this.playlistPlayback.items=this.playlistPlayback.items.filter(item=>resolutionKey(item)!==failed);if(!this.playlistPlayback.items.length)this.playlistPlayback=null}}if(this.mode==='repeat'&&prior&&!code)this.queue.unshift(prior);else if(!this.queue.length&&this.playlistPlayback?.repeat)this.queue.push(...this.playlistCycle());else if(!this.queue.length&&this.playlistPlayback)this.playlistPlayback=null;if(this.queue.length)this.nextFadeInMs=Math.max(this.nextFadeInMs,fallbackFadeInMs);this.next();this.emit('state',this.state());}
}
