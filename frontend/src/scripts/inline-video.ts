let current:HTMLVideoElement | undefined;

export function releaseVideo(player:HTMLVideoElement) {
  if (current === player) current=undefined;
  player.pause();
  player.removeAttribute('src');
  player.removeAttribute('poster');
  player.load();
}

export function playInline(player:HTMLVideoElement,url:string,poster:string) {
  if (current && current!==player) current.pause();
  current=player;
  player.poster=poster;
  player.src=url;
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
