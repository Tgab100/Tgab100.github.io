const placeOf=el=>Math.max(0,Math.min(document.documentElement.scrollHeight-innerHeight,scrollY+el.getBoundingClientRect().top-64));
document.querySelectorAll('.nav a[href^="#"],a.btn[href^="#"],.idx a').forEach(link=>link.addEventListener('click',event=>{
 const target=document.getElementById(link.hash.slice(1));
 if(!target||target.closest('.it'))return;
 event.preventDefault();
 if(link.hash!==location.hash)history.pushState(null,'',link.hash);
 Motion.go(placeOf(target));
}));
document.querySelectorAll('a[href^="#"]').forEach(link=>link.addEventListener('click',event=>{
 if(!event.defaultPrevented&&link.hash===location.hash)window.dispatchEvent(new Event('hashchange'));
}));

// The logo is the way back to the top, so it also clears a project from the address.
document.querySelector('.brand').addEventListener('click', event => {
  event.preventDefault();
  if(location.hash)history.replaceState(null,'',location.href.split('#')[0]);
  Motion.go(0);
});
