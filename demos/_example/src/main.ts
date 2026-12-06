import '../../../site/src/theme.css';
import './style.css';

const message = document.querySelector<HTMLElement>('[data-testid="demo-message"]');
if (message) message.textContent = 'The example demo is online.';
