// The privacy page: the theme switch, and the page built one element after another.
import './kit/pixel-cursor.js';
import './kit/focus-ring.js';
import { build } from './kit/game.js';
import { installTooltips } from './kit/tooltip.js';
import { installTheme } from './theme.js';

installTooltips();
installTheme();
build(document.querySelectorAll('.top > .brand, .top nav a, .top > button, .policy > *, .foot > *'));
