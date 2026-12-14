document.querySelectorAll('a[href^="#"]').forEach(link=>link.addEventListener('click',()=>{
 if(link.hash===location.hash)window.dispatchEvent(new Event('hashchange'));
}));

const jumpTop = document.querySelector('.jump-top');
function syncJumpTop() {
  const hide = window.scrollY < Math.min(500, innerHeight * .65);
  if (jumpTop.hidden !== hide) jumpTop.hidden = hide;
}
window.addEventListener('scroll', syncJumpTop, {passive: true});
window.addEventListener('resize', syncJumpTop);
window.addEventListener('pageshow', syncJumpTop);
jumpTop.addEventListener('click', event => {
  event.preventDefault();
  if(location.hash)history.replaceState(null,'',location.href.split('#')[0]);
  window.scrollTo({top:0,behavior:'auto'});
  document.querySelector('.brand').focus({preventScroll:true});
});
syncJumpTop();
