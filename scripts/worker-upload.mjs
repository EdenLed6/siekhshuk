export function workerUpload(bytes, compatibilityDate) {
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify({
    main_module: 'index.js', compatibility_date: compatibilityDate,
    // Google token and signing key requests reject redirects.
    compatibility_flags: ['fetch_redirect_error'],
    keep_bindings: ['d1', 'plain_text', 'secret_text'],
  })], {type:'application/json'}));
  form.append('index.js', new Blob([bytes], {type:'application/javascript+module'}), 'index.js');
  return form;
}
