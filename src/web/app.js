// Start van de webbeheer
import { render } from './router.js';

window.addEventListener('hashchange', () => {
  document.querySelector('.app')?.classList.remove('open');
  render();
});
render();
