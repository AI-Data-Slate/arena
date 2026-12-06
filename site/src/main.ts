import './fonts/share-tech-mono.css';
import './fonts/cinzel.css';
import './theme.css';

const status = document.querySelector<HTMLElement>('[data-testid="arena-status"]');
if (status) {
  status.textContent = 'SYSTEM READY — awaiting demo manifests.';
}
