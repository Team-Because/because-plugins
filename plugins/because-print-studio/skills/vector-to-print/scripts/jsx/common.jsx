// Shared helpers (ExtendScript / ES3). CFG is prepended by vecprint.py.
function r(n){return Math.round(n*1000)/1000}
function esc(s){return '"'+String(s).replace(/\\/g,"\\\\").replace(/"/g,'\\"').replace(/[\r\n\t\x00-\x1f]/g," ")+'"';}
function toJSON(v){if(v===null||v===undefined)return "null";if(typeof v=="number")return isFinite(v)?String(v):"null";if(typeof v=="boolean")return String(v);if(typeof v=="string")return esc(v);var a=[],i;if(v instanceof Array){for(i=0;i<v.length;i++)a.push(toJSON(v[i]));return "["+a.join(",")+"]";}for(i in v)a.push(esc(i)+":"+toJSON(v[i]));return "{"+a.join(",")+"}";}
function writeText(path,s){var f=new File(path);f.encoding="UTF-8";f.open("w");f.write(s);f.close();}
function exportPNG(doc,path,pxPerPt){
 // PNG export writes nothing for Large Canvas documents, image capture does (72 ppi of script units = 1 px per script point)
 if(sfOf(doc)>1){var c=new ImageCaptureOptions();c.resolution=72;c.antiAliasing=true;c.transparency=false;doc.imageCapture(new File(path),doc.artboards[doc.artboards.getActiveArtboardIndex()].artboardRect,c);return;}
 var o=new ExportOptionsPNG24();o.artBoardClipping=true;o.transparency=false;o.antiAliasing=true;var s=Math.min(pxPerPt*100,700);o.horizontalScale=s;o.verticalScale=s;doc.exportFile(new File(path),ExportType.PNG24,o);}

// The mask of a clipping group is its first (topmost) child; it may be wrapped in a sub-group.
function clipOf(g){var x=g.pageItems[0];if(x.typename=="GroupItem")return clipOf(x);return x;}
// Shapes that really bound the visible art (a clip mask is the silhouette; art hidden by it does not count).
function silhouetteShapes(it,arr){if(it.typename=="GroupItem"){if(it.clipped){var c=clipOf(it);if(c){arr.push(c);return;}}for(var k=0;k<it.pageItems.length;k++)silhouetteShapes(it.pageItems[k],arr);}else if(it.typename=="PathItem"){if(it.filled||it.stroked)arr.push(it);}else arr.push(it);}
function unionB(bs){var u=null;for(var i=0;i<bs.length;i++){var b=bs[i];if(!u)u=[b[0],b[1],b[2],b[3]];else u=[Math.min(u[0],b[0]),Math.max(u[1],b[1]),Math.max(u[2],b[2]),Math.min(u[3],b[3])];}return u;}

// Every layer including sub-layers.
function layersAll(doc){var a=[];function rec(L){a.push(L);for(var i=0;i<L.layers.length;i++)rec(L.layers[i]);}for(var i=0;i<doc.layers.length;i++)rec(doc.layers[i]);return a;}
// Visit every item, descending into groups and compound paths.
function walkItem(it,fn){fn(it);var t=it.typename;if(t=="GroupItem"){for(var k=0;k<it.pageItems.length;k++)walkItem(it.pageItems[k],fn);}else if(t=="CompoundPathItem"){for(var j=0;j<it.pathItems.length;j++)fn(it.pathItems[j]);}}
function walkAll(doc,fn){var ls=layersAll(doc);for(var i=0;i<ls.length;i++){var L=ls[i];for(var k=0;k<L.pageItems.length;k++){walkItem(L.pageItems[k],fn);}}}

// Bounds of what is actually painted on visible layers (clip-aware, stroke-inclusive), in document points: [left,top,right,bottom].
function seenBounds(doc){var bs=[];var ls=layersAll(doc);for(var i=0;i<ls.length;i++){var L=ls[i];if(!L.visible)continue;for(var k=0;k<L.pageItems.length;k++){var it=L.pageItems[k];if(it.hidden)continue;if(it.typename=="PathItem"&&it.guides)continue;var a=[];try{silhouetteShapes(it,a);}catch(e){continue;}for(var j=0;j<a.length;j++){try{bs.push(a[j].clipping?a[j].geometricBounds:a[j].visibleBounds);}catch(e2){}}}}return bs.length?unionB(bs):null;}

function openSource(cfg){
 var f=new File(cfg.source);
 if(cfg.ext=="pdf"){var po=app.preferences.PDFFileOptions;po.pageToOpen=cfg.page||1;try{po.pDFCropToBox=PDFBoxType.PDFCROPBOX;}catch(e){}return app.open(f);}
 return app.open(f);
}

// Which of the requested font families are installed (case-insensitive, family or PostScript name).
function fontCheck(families){var have={};for(var i=0;i<app.textFonts.length;i++){var t=app.textFonts[i];try{have[t.family.toLowerCase()]=1;have[t.name.toLowerCase()]=1;}catch(e){}}var out=[];for(var j=0;j<families.length;j++){var q=families[j].toLowerCase();out.push({family:families[j],installed:!!(have[q]||have[q.replace(/ /g,"")]||have[q.replace(/ /g,"-")])});}return out;}

// Large Canvas documents (pages over 227 in) store everything at 1/10: every number read from a script must be multiplied by this.
function sfOf(doc){try{return doc.scaleFactor||1;}catch(e){return 1;}}

function isGradOrPattern(c){var t=c.typename;return t=="GradientColor"||t=="PatternColor";}

// Facts about an open document. Cheap enough to run before and after.
function gatherFacts(doc){
 var f={colorSpace:String(doc.documentColorSpace).replace("DocumentColorSpace.",""),artboards:[],layers:[],fonts:{},textFrames:0,placed:[],raster:[],symbols:0,plugin:0,mesh:0,
  strokes:0,gradientStrokes:0,patternStrokes:0,gradientFills:0,patternFills:0,hiddenItems:0,hiddenLayers:0,lockedLayers:0,clipGroups:0,emptyPaths:0,emptyGroups:0,compound:0,spotColors:[]};
 for(var i=0;i<doc.artboards.length;i++){var R=doc.artboards[i].artboardRect;f.artboards.push({name:doc.artboards[i].name,w:r((R[2]-R[0])*sfOf(doc)),h:r((R[1]-R[3])*sfOf(doc)),left:r(R[0]),top:r(R[1])});}
 var ls=layersAll(doc);for(var i=0;i<ls.length;i++){f.layers.push(ls[i].name);if(!ls[i].visible)f.hiddenLayers++;if(ls[i].locked)f.lockedLayers++;}
 walkAll(doc,function(x){var t=x.typename;
  try{if(x.hidden)f.hiddenItems++;}catch(e){}
  if(t=="PathItem"){
   try{if(x.stroked&&!x.clipping){f.strokes++;var sc=x.strokeColor.typename;if(sc=="GradientColor")f.gradientStrokes++;else if(sc=="PatternColor")f.patternStrokes++;}}catch(e){}
   try{if(x.filled){var fc=x.fillColor.typename;if(fc=="GradientColor")f.gradientFills++;else if(fc=="PatternColor")f.patternFills++;}}catch(e){}
   try{if(!x.filled&&!x.stroked&&!x.clipping&&x.parent.typename!="CompoundPathItem")f.emptyPaths++;}catch(e){}
  }else if(t=="GroupItem"){try{if(x.clipped)f.clipGroups++;if(x.pageItems.length==0)f.emptyGroups++;}catch(e){}}
  else if(t=="CompoundPathItem")f.compound++;
  else if(t=="TextFrame"){f.textFrames++;try{var ca=x.textRange.characterAttributes;var key=ca.textFont.family+" / "+ca.textFont.name;f.fonts[key]=(f.fonts[key]||0)+1;}catch(e){f.fonts["(unreadable font)"]=(f.fonts["(unreadable font)"]||0)+1;}}
  else if(t=="PlacedItem"){var p="MISSING LINK";try{p=x.file.fsName;}catch(e){}f.placed.push(p);}
  else if(t=="RasterItem"){try{var m=x.matrix;f.raster.push({ppi:r(72/Math.sqrt(m.mValueA*m.mValueA+m.mValueB*m.mValueB)/sfOf(doc)),space:String(x.imageColorSpace).replace("ImageColorSpace.","")});}catch(e){}}
  else if(t=="SymbolItem")f.symbols++;else if(t=="PluginItem")f.plugin++;else if(t=="MeshItem")f.mesh++;
 });
 for(var s=0;s<doc.spots.length;s++){var n=doc.spots[s].name;if(n!="[Registration]"&&n!="[None]")f.spotColors.push(n);}
 f.art=seenBounds(doc);
 return f;
}

// Move everything into a new document on a Large Canvas (or back to a normal one). Returns the new document, with the art placed
// relative to its page exactly as it was relative to the old page. wT/hT are the REAL final page size in points.
function transferToCanvas(src,wT,hT,cmyk,large){
 var srcAB=src.artboards[0].artboardRect.slice(0),srcArt=seenBounds(src),srcName=src.artboards[0].name;
 var pre=new DocumentPreset();pre.units=RulerUnits.Inches;pre.colorMode=cmyk?DocumentColorSpace.CMYK:DocumentColorSpace.RGB;
 pre.width=large?Math.max(wT,17000):wT;pre.height=hT;
 var nd=app.documents.addDocument("Print",pre);
 if(large&&sfOf(nd)<2)throw new Error("this Illustrator version did not make a Large Canvas document (needs Illustrator 2020 or newer)");
 var k=sfOf(nd),w=wT/k,h=hT/k,R=nd.artboards[0].artboardRect,mx=(R[0]+R[2])/2,my=(R[1]+R[3])/2;
 nd.artboards[0].artboardRect=[mx-w/2,my+h/2,mx+w/2,my-h/2];nd.artboards[0].name=srcName;
 var spare=[];for(var i=0;i<nd.layers.length;i++)spare.push(nd.layers[i]);
 function copyLayer(from,into){
  into.name=from.name;
  for(var j=from.layers.length-1;j>=0;j--)copyLayer(from.layers[j],into.layers.add());
  var items=[];for(var q=0;q<from.pageItems.length;q++)items.push(from.pageItems[q]);
  for(var q=0;q<items.length;q++)items[q].duplicate(into,ElementPlacement.PLACEATEND);
 }
 for(var i=src.layers.length-1;i>=0;i--)copyLayer(src.layers[i],nd.layers.add());
 for(var i=0;i<spare.length;i++){try{spare[i].remove();}catch(e){}}
 app.activeDocument=nd;
 var now=seenBounds(nd);
 var abx=(srcAB[0]+srcAB[2])/2,aby=(srcAB[1]+srcAB[3])/2;
 var dx=(mx+(srcArt[0]-abx))-now[0],dy=(my+(srcArt[1]-aby))-now[1];
 var T=app.getTranslationMatrix(dx,dy);
 nd.selection=null;app.executeMenuCommand('selectall');var sel=nd.selection;
 for(var i=0;i<sel.length;i++)sel[i].transform(T,true,true,true,true,1,Transformation.DOCUMENTORIGIN);
 nd.selection=null;
 return nd;
}
