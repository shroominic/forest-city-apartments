import { rentalUnitLabel } from './unit-address.js';

export function createWaitlist() {
  const dialog = document.getElementById('waitlist-dialog');
  const form = document.getElementById('waitlist-form');
  const title = document.getElementById('waitlist-title');
  const address = document.getElementById('waitlist-unit');
  const email = document.getElementById('waitlist-email');
  const error = document.getElementById('waitlist-error');
  const submit = form.querySelector('button[type=submit]');
  const done = document.getElementById('waitlist-done');
  let selection = null;

  const nativeModal = typeof dialog.showModal === 'function' && typeof dialog.close === 'function';
  let overlay, returnFocus;
  if (!nativeModal) {
    overlay = document.createElement('div');
    overlay.className = 'waitlist-overlay';
    overlay.hidden = true;
    dialog.before(overlay);
    overlay.append(dialog);
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    // Older Safari does not trap focus or send a native cancel event.
    dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
      } else if (event.key === 'Tab') {
        const active = [...dialog.querySelectorAll('button, input')].filter(
          element => !element.disabled && element.getClientRects().length,
        );
        const first = active[0], last = active[active.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });
  }
  function closed() {
    if (dialog.hasAttribute('open')) return;
    selection = null;
    form.reset();
  }
  function close() {
    if (nativeModal) {
      dialog.close();
    } else {
      dialog.removeAttribute('open');
      overlay.hidden = true;
      closed();
      returnFocus?.focus();
    }
  }
  done.addEventListener('click', close);
  document.getElementById('waitlist-close').addEventListener('click', close);
  dialog.addEventListener('close', closed);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled || !selection || !form.reportValidity()) return;
    const sending = selection;
    submit.disabled = true;
    submit.textContent = 'Joining…';
    error.textContent = '';
    try {
      const response = await fetch('/api/rental-waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.value.trim(), unitId: sending.id }),
      });
      if (selection !== sending || !dialog.hasAttribute('open')) return;
      if (response.status === 429) {
        error.textContent = 'Please wait a minute and try again.';
        return;
      }
      if (!response.ok || (await response.json()).ok !== true) throw new Error('Waitlist request failed');
      if (selection !== sending || !dialog.hasAttribute('open')) return;
      form.hidden = true;
      form.reset();
      title.textContent = 'You’re on the list';
      done.hidden = false;
      done.focus();
    } catch {
      if (selection === sending && dialog.hasAttribute('open'))
        error.textContent = 'Couldn’t join the waitlist. Please try again.';
    } finally {
      if (selection === sending && dialog.hasAttribute('open')) {
        submit.disabled = false;
        submit.textContent = 'Join waitlist';
      }
    }
  });

  return function open(building, unit) {
    selection = { id: unit.id };
    const block = building.kind === 'villa' ? 'Villa ' : 'Block ';
    address.textContent = [building.label, block + building.block, rentalUnitLabel(unit, building)].join(' · ');
    form.reset();
    title.textContent = 'Join rental waitlist';
    error.textContent = '';
    form.hidden = false;
    done.hidden = true;
    submit.disabled = false;
    submit.textContent = 'Join waitlist';
    if (nativeModal) {
      dialog.showModal();
    } else {
      const active = document.activeElement;
      returnFocus = active && active !== document.body ? active : document.querySelector('#info-card .rental-cta');
      overlay.hidden = false;
      dialog.setAttribute('open', '');
    }
    email.focus();
  };
}
