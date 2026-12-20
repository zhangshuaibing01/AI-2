// Small, whitelisted facts already returned by product discovery.
export const imageHosts=['m.media-amazon.com','images-na.ssl-images-amazon.com','images-eu.ssl-images-amazon.com','images-fe.ssl-images-amazon.com','images.amazon.com']
export function catalogImage(value){
 try{const u=new URL(typeof value==='string'?value:'');return u.protocol==='https:'&&imageHosts.includes(u.hostname)&&!u.username&&!u.password&&!u.port&&u.href.length<=1200?u.href:''}catch{return ''}
}
const value=(x,n=200)=>typeof x==='string'?x.trim().slice(0,n):''
export function catalogFacts(row){
 const image=[row?.image_url,row?.small_image_url,row?.image,row?.main_image].map(catalogImage).find(Boolean)
 const facts={image_url:image,brand:value(row?.brand_name)||value(row?.brand),category:value(row?.category_name)||value(row?.category)||value(row?.product_type),variation:value(row?.variation_theme)||value(row?.variation_name)||value(row?.variation)}
 return Object.fromEntries(Object.entries(facts).filter(([,v])=>v))
}
