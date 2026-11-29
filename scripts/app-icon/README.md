# Glass app icon

The official icon (29 Nov 2026) is the liquid-glass "t" from tracking.so's hero.

1. `python bake-glass-t.py source-flat.png t.png "" 2048`
   bakes the glass letter (numpy, scipy, pillow). The source is the old flat icon,
   kept here as `source-flat.png` because `icon.png` is now the glass one.
2. `node render.cjs` renders `ios-1024.png` (full-bleed, iOS/Android/Play mask the corners),
   `watch-1024.png` (rim follows the watch circle) and `rounded-1024.png` (transparent
   corners, for favicons, PWA icons and in-app logos).
3. Resize those into the app, web app, backend OG and website icons.
