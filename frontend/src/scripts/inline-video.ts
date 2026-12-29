let current:HTMLVideoElement | undefined;

export function releaseVideo(player:HTMLVideoElement) {
  if (current === player) current=undefined;
  player.pause();
  player.removeAttribute('src');
  player.removeAttribute('poster');
  player.load();
}

export function playInline(player:HTMLVideoElement,url:string,poster:string,mobileVideo?:string) {
  if (current && current!==player) current.pause();
  current=player;
  player.poster=poster;
  // A narrow window can still be a high-density screen or go fullscreen.
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  player.src=mobileVideo && connection?.saveData ? mobileVideo : url;
  player.play().catch(()=>{ /* Native controls stay available if autoplay is blocked. */ });
}

document.addEventListener('play',event=>{
  if (!(event.target instanceof HTMLVideoElement)) return;
  if (current && current!==event.target) current.pause();
  current=event.target;
},true);
document.addEventListener('visibilitychange',()=>{
  if (document.hidden && current && document.pictureInPictureElement!==current) current.pause();
});
