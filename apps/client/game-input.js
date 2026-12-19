// Also embedded verbatim in sandbox documents. Keep this independent of the host.
(() => {
  if (document.getElementById('chamber-game-input')) return;

  const editable = 'input:not([type=button],[type=submit],[type=reset]),textarea,[contenteditable]:not([contenteditable=false]),[data-allow-select],pre,code';
  const style = document.createElement('style');
  style.id = 'chamber-game-input';
  style.textContent = `
    @layer gameDefaults {
      html,body,body * {
        touch-action: manipulation;
        touch-action: pan-x pan-y;
        -webkit-user-select: none;
        user-select: none;
        -webkit-touch-callout: none;
      }
      canvas { touch-action: none; }
    }
    :is(${editable}), :is(${editable}) * {
      -webkit-user-select: text;
      user-select: text;
      -webkit-touch-callout: default;
    }
    @media (any-pointer: coarse) {
      html body :is(input,textarea,select,[contenteditable=true]) { font-size: 16px !important; }
    }
  `;
  document.head.append(style);

  const guard = event => {
    if (event.cancelable && !event.target?.closest?.(editable)) event.preventDefault();
  };
  const active = {capture: true, passive: false};
  document.addEventListener('selectstart', guard, active);
  document.addEventListener('contextmenu', event => {
    if (event.pointerType === 'touch' || matchMedia('(pointer: coarse)').matches) guard(event);
  }, active);
  // Prevent browser magnification without swallowing game taps or camera events.
  for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, guard, active);
  document.addEventListener('touchmove', event => {
    if (event.touches.length > 1) guard(event);
  }, active);
  document.addEventListener('wheel', event => {
    if (event.ctrlKey) guard(event);
  }, active);
})();
