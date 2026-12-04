const user = JSON.parse(localStorage.getItem('rh_user'));
if (user) {
  fetch('/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: user.phone, pin: 'check' })
  }).then(res => {
    if (res.status === 403) {
      localStorage.removeItem('rh_user');
      localStorage.removeItem('rh_token');
      alert('Your account has been banned. You will be logged out.');
      window.location.href = 'login.html';
    }
  }).catch(() => {});
}
