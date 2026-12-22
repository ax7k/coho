// Which parts of a model this browser already has. The small files of a download arrive first and the weights last, so a part
// counts only when both of its files are here. Otherwise an interrupted download would look finished.
export async function stored(model,parts){
 try{
  if(!await caches.has('transformers-cache'))return [];
  const keys=await (await caches.open('transformers-cache')).keys();
  const files=keys.map(({url})=>url.split('?')[0]).filter(url=>url.includes(model));
  return parts.filter(part=>['.onnx','.onnx_data'].every(end=>files.some(url=>url.endsWith('/'+part+end))));
 }catch{return []}
}
