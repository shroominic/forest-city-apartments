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

  function close() {
    dialog.close();
  }
  done.addEventListener('click', close);
  document.getElementById('waitlist-close').addEventListener('click', close);
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    selection = null;
    form.reset();
  });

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
      if (selection !== sending || !dialog.open) return;
      if (response.status === 429) {
        error.textContent = 'Please wait a minute and try again.';
        return;
      }
      if (!response.ok || (await response.json()).ok !== true) throw new Error('Waitlist request failed');
      if (selection !== sending || !dialog.open) return;
      form.hidden = true;
      form.reset();
      title.textContent = 'You’re on the list';
      done.hidden = false;
      done.focus();
    } catch {
      if (selection === sending && dialog.open)
        error.textContent = 'Couldn’t join the waitlist. Please try again.';
    } finally {
      if (selection === sending && dialog.open) {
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
    dialog.showModal();
    email.focus();
  };
}
