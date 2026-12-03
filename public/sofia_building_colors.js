/* Original color rules for source-annotated Sofia building facades.
 * Uses verified OSM tag values when present; never infers real materials
 * from a building type or guesses a photographed surface.
 */
const MATERIAL_PALETTE=Object.freeze({
 brick:0x9c6e5d,concrete:0xaaa9a1,glass:0x658692,
 stone:0xb5aa9a,plaster:0xd9cbb9,wood:0x896d53,metal:0x7d8c92
});
const HEX=/^#[0-9a-f]{6}$/i;
export function buildingColors(building,fallbackFacade,fallbackRoof){
 const appearance=building?.appearance;
 const taggedFacade=appearance?.facade;
 const taggedRoof=appearance?.roof;
 const material=appearance?.material;
 const facade=HEX.test(taggedFacade||'')?Number.parseInt(taggedFacade.slice(1),16):
   Object.hasOwn(MATERIAL_PALETTE,material)?MATERIAL_PALETTE[material]:fallbackFacade;
 const roof=HEX.test(taggedRoof||'')?Number.parseInt(taggedRoof.slice(1),16):fallbackRoof;
 return {facade,roof,tagged:facade!==fallbackFacade||roof!==fallbackRoof};
}
