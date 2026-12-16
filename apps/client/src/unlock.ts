import { signIn } from './studio';

const dialog = document.createElement('dialog');
dialog.style.cssText = 'background:#14181b;color:white;border:1px solid #475554;border-radius:8px;padding:24px;width:min(340px,80vw);font:16px system-ui';
dialog.innerHTML = `<form style="display:grid;gap:14px">
  <strong>Studio</strong>
  <label for="access">World access key</label>
  <input style="padding:10px" type="password" id="access" required autocomplete="off" pattern="[a-f0-9]{64}">
  <button style="padding:10px;background:#ff652b;color:#111;font-weight:700" type="submit">Open Studio</button>
  <output role="alert"></output>
</form>`;
document.body.append(dialog);
dialog.oncancel = event => event.preventDefault();
dialog.showModal();
dialog.querySelector('form')!.onsubmit = async event => {
  event.preventDefault();
  const input = dialog.querySelector('input')!;
  const button = dialog.querySelector('button')!;
  const output = dialog.querySelector('output')!;
  button.disabled = true;
  try {
    if (!await signIn(input.value)) {
      output.textContent = 'Access denied. Check the key or try again later.';
      return;
    }
    await import('./main');
    dialog.remove();
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Studio failed");
    output.textContent = 'Unable to open Studio.';
  } finally {
    input.value = '';
    button.disabled = false;
  }
};
