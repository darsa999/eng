// Opens and closes the header menu on small screens.
const button = document.querySelector('.burger'), nav = document.querySelector('#menu');
const set = (open) => {
  button.setAttribute('aria-expanded', String(open));
  button.setAttribute('aria-label', open ? 'მენიუს დახურვა' : 'მენიუს გახსნა');
  nav.classList.toggle('open', open);
};
const isOpen = () => nav.classList.contains('open');

button.addEventListener('click', () => set(!isOpen()));
nav.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
addEventListener('hashchange', () => set(false));
document.addEventListener('pointerdown', (e) => { if (isOpen() && !e.target.closest('.top')) set(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) { set(false); button.focus(); } });
