import source from '../dist/data/produce.json' with {type:'json'};

// Historical image metadata stays in the archive, including for ingredient search.
export default {...source,products:source.products.map(({image,imageCaption,imageStatus,...product})=>product)};
