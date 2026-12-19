// Starting points for a new house. Settings left out take the defaults (settings.mjs).

export const PRESETS = [
  {id: "villa", name: "Villa, 1½ storeys", settings: {width: 11, depth: 8, floors: 1, floorHeight: 2.6, halfStorey: true, kneeWall: 0.9, foundation: 0.5, roofType: "gable", roofPitch: 40, overhang: 0.5, wallCladding: "horizontal", roofMaterial: "tiles"}},
  {id: "farmhouse", name: "Farmhouse, 2 storeys", settings: {width: 12, depth: 7, floors: 2, floorHeight: 2.6, foundation: 0.6, roofType: "gable", roofPitch: 38, overhang: 0.4, winFront: 3, winBack: 3, winStyle: "six", wallCladding: "lockpanel", roofMaterial: "seamed"}},
  {id: "bungalow", name: "Bungalow, hip roof", settings: {width: 14, depth: 9, floors: 1, floorHeight: 2.6, foundation: 0.3, roofType: "hip", roofPitch: 22, overhang: 0.7, winFront: 3, winBack: 3, winLeft: 2, winRight: 2, winW: 1.2, winStyle: "two", wallCladding: "vertical", roofMaterial: "tiles"}},
  {id: "garage", name: "Garage", settings: {width: 6, depth: 7, floors: 1, floorHeight: 2.6, foundation: 0.1, roofType: "gable", ridge: "depth", roofPitch: 20, overhang: 0.3, winFront: 0, winBack: 0, winLeft: 1, winRight: 0, winStyle: "single", doorW: 2.4, doorH: 2.2, chimney: false, wallCladding: "corrugated", roofMaterial: "corrugated"}},
];
