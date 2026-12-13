export async function upload(endpoint, file, kind) {
  if (!file || !['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 16000000) {
    throw new Error('Choose a PNG, JPEG or WebP image under 16 MB.');
  }
  const source = await createImageBitmap(file);
  try { return await uploadDrawing(endpoint, source, kind); }
  finally { source.close(); }
}

export async function uploadDrawing(endpoint, source, kind) {
  const body = new FormData();
  body.append('kind', kind);
  async function render(field, width, height, padding) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (kind !== 'logo') {
      context.fillStyle = 'white';
      context.fillRect(0,0,width,height);
    }
    context.imageSmoothingQuality = 'high';
    const ratio = Math.min((width-2*padding)/source.width,(height-2*padding)/source.height);
    const scaledWidth = source.width * ratio;
    const scaledHeight = source.height * ratio;
    context.drawImage(source,(width-scaledWidth)/2,(height-scaledHeight)/2,scaledWidth,scaledHeight);
    const image = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', .94));
    if (image?.type !== 'image/webp') throw new Error('Use a browser with WebP export support to upload plans.');
    body.append(field, image, `${field}.webp`);
  }
  if (kind === 'plan') {
    await render('image',1800,1800,50);
    await render('small',320,320,9);
  } else if (kind === 'logo') await render('image',320,320,0);
  else await render('image',1920,1280,110);
  const response = await fetch(`${endpoint}/media`, { method:'POST', body });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Upload failed.');
  return result.file;
}
