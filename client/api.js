export async function api(path, { method = 'GET', body, form } = {}) {
  const res = await fetch('/admin/api' + path, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: form || (body ? JSON.stringify(body) : undefined),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/login') window.dispatchEvent(new Event('nook-locked'));
  if (!res.ok) throw new Error(data.error || res.statusText || 'Request failed');
  return data;
}

export async function putFace(id, bytes) {
  const res = await fetch('/admin/api/faces/' + encodeURIComponent(id), {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'image/png' },
    body: bytes,
  });
  if (!res.ok) throw new Error('Could not save the drawing');
}
