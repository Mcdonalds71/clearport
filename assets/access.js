(function () {
  const form = document.getElementById('accessForm');
  const feedback = document.getElementById('feedback');
  const B = window.ClearportBackend;
  if (!form || !B) return;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = form.querySelector('button[type="submit"]');
    const mode = form.dataset.mode;
    const payload = Object.fromEntries(new FormData(form));

    feedback.textContent = '';
    feedback.className = 'form-status';
    submit.disabled = true;

    try {
      if (mode === 'signup') {
        await B.signUp(payload);
        feedback.className = 'form-status ok';
        feedback.textContent = 'Workspace created. Opening your private clearing desk...';
      } else {
        await B.signIn(payload);
        feedback.className = 'form-status ok';
        feedback.textContent = 'Signed in. Opening your workspace...';
      }
      setTimeout(() => location.assign('dashboard.html'), 250);
    } catch (err) {
      feedback.textContent = err?.message || 'Unable to continue. Please check your details.';
      submit.disabled = false;
    }
  });
})();
