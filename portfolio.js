document.querySelectorAll('a[href^="#"]').forEach(link=>link.addEventListener('click',()=>{
 if(link.hash===location.hash)window.dispatchEvent(new Event('hashchange'));
}));

// The logo is the way back to the top, so it also clears a project from the address.
document.querySelector('.brand').addEventListener('click', event => {
  event.preventDefault();
  if(location.hash)history.replaceState(null,'',location.href.split('#')[0]);
  window.scrollTo({top:0,behavior:'auto'});
});
