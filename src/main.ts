import css from './ui/style.css?inline';
import { bootstrap } from './app';

const style = document.createElement('style');
style.textContent = css;
document.head.appendChild(style);

let root = document.getElementById('app');
if (!root) {
  root = document.createElement('div');
  root.id = 'app';
  document.body.appendChild(root);
}
bootstrap(root);
