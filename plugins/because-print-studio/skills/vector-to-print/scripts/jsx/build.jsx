// Vector -> editable AI master + flattened print PDF. Opens the source, never saves over it.
(function(){
app.userInteractionLevel=UserInteractionLevel.DONTDISPLAYALERTS;
var doc=null,step="open",rep={warnings:[],changes:{},outputs:{}};
function warn(s){rep.warnings.push(s);}
try{
 step="fonts";
 rep.fontCheck=CFG.fontFamilies&&CFG.fontFamilies.length?fontCheck(CFG.fontFamilies):[];
 var badFonts=[];for(var i=0;i<rep.fontCheck.length;i++)if(!rep.fontCheck[i].installed)badFonts.push(rep.fontCheck[i].family);
 if(badFonts.length&&!CFG.allowMissingFonts)throw new Error("FONTS NOT INSTALLED: "+badFonts.join(", "));
 if(badFonts.length)warn("fonts not installed, Illustrator substituted them: "+badFonts.join(", "));
 step="open";doc=openSource(CFG);
 step="facts";rep.before=gatherFacts(doc);
 if(!rep.before.art)throw new Error("nothing visible to print in this file (every layer is hidden or empty)");

 // ---- 1. unlock (visibility is left alone for now) ---------------------------------------------
 step="unlock";
 var lay=layersAll(doc);for(var i=0;i<lay.length;i++)lay[i].locked=false;
 try{app.executeMenuCommand('unlockAll');}catch(e){}

 // ---- 2. embed linked images (before anything is shown, so hidden ones can be left alone) ---------
 step="embed";
 var pl=[];walkAll(doc,function(x){if(x.typename=="PlacedItem")pl.push(x);});
 var emb=0,miss=0,hid=0;
 for(var i=0;i<pl.length;i++){var pi=pl[i];try{if(pi.hidden){hid++;continue;}pi.embed();emb++;}catch(e){miss++;}}
 rep.changes.linksEmbedded=emb;
 if(miss)warn(miss+" linked image(s) could not be embedded (the link is missing). They will be blank in the PDF. Put the image next to the source file and run again.");
 if(hid)warn(hid+" hidden linked image(s) were left linked; hidden art is not printed.");

 // ---- 3. show everything so it can be transformed, remember what was hidden --------------------
 step="show";
 var hiddenItems=[];walkAll(doc,function(x){try{if(x.hidden)hiddenItems.push(x);}catch(e){}});
 lay=layersAll(doc);var layVis=[];for(var i=0;i<lay.length;i++){layVis.push(lay[i].visible);lay[i].visible=true;}
 try{app.executeMenuCommand('showAll');}catch(e){}

 // ---- 4. size ---------------------------------------------------------------------------------
 step="size";
 var AB=doc.artboards,nAB=AB.length,origR=[];for(var i=0;i<nAB;i++){var q=AB[i].artboardRect;origR.push([q[0],q[1],q[2],q[3]]);}
 var art=rep.before.art,ref=origR[0];
 var SF0=sfOf(doc);   // the source may itself be a Large Canvas file
 if(nAB>1&&(CFG.cropToArt||CFG.width||CFG.height))throw new Error("this file has "+nAB+" artboards; --width/--height/--size/--crop-to-art only work with one. Use --scale, or split the file first");
 if(CFG.cropToArt){var pad=(CFG.pad||0)/SF0;ref=[art[0]-pad,art[1]+pad,art[2]+pad,art[3]-pad];}
 var refW=ref[2]-ref[0],refH=ref[1]-ref[3],S=1;
 var wantW=CFG.width||0,wantH=CFG.height||0;   // real points
 if(CFG.scale)S=CFG.scale;
 else if(wantW&&wantH)S=Math.min(wantW/(refW*SF0),wantH/(refH*SF0));
 else if(wantW)S=wantW/(refW*SF0);
 else if(wantH)S=wantH/(refH*SF0);
 var realScale=S,finalW=Math.max(refW*SF0*S,wantW),finalH=Math.max(refH*SF0*S,wantH);
 // Above 200 in a page needs Illustrator's Large Canvas (values stored at 1/10). Build at 1/10 here, move to a large document afterwards.
 var big=Math.max(finalW,finalH)>14400.5;
 if(Math.max(finalW,finalH)>163000)throw new Error("PAGE TOO BIG: "+r(finalW/72)+" x "+r(finalH/72)+" in is over Illustrator's Large Canvas limit (2270 in / 57 m). Split it into panels.");
 if(big&&nAB>1)throw new Error("pages over 200 in are only supported for files with one artboard. Split the file first");
 var SFT=big?10:1;
 S=S*SF0/SFT;
 var tgtW=wantW/SFT,tgtH=wantH/SFT;   // requested page in the units used while sizing
 rep.changes.scale=r(realScale);rep.changes.cropToArt=!!CFG.cropToArt;rep.changes.largeCanvas=big;
 // Illustrator's canvas is a bounded square (227 in) and the page can only grow where there is canvas left. A page that starts in a corner
 // runs off it ('CoOA' error) long before the real limit, so find a centre point where the FINAL page fits, move everything there, scale about it.
 var centred=false,tcx=0,tcy=0;
 if(Math.abs(S-1)>1e-9){
  var U=origR[0].slice(0);for(var i=1;i<nAB;i++){var q=origR[i];U=[Math.min(U[0],q[0]),Math.max(U[1],q[1]),Math.max(U[2],q[2]),Math.min(U[3],q[3])];}
  var base=(nAB==1)?ref:U;
  var cx=(base[0]+base[2])/2,cy=(base[1]+base[3])/2;
  var fw0=Math.max((base[2]-base[0])*S,tgtW),fh0=Math.max((base[1]-base[3])*S,tgtH);
  var cxs=[cx,0,-2000,2000,-4000,4000],cys=[cy,0,fh0/2,2000,4000,6000,8000,10000],found=false;
  var keepR=AB[0].artboardRect.slice(0);
  for(var a1=0;a1<cxs.length&&!found;a1++)for(var b1=0;b1<cys.length&&!found;b1++){
   try{AB[0].artboardRect=[cxs[a1]-fw0/2,cys[b1]+fh0/2,cxs[a1]+fw0/2,cys[b1]-fh0/2];tcx=cxs[a1];tcy=cys[b1];found=true;}catch(e){}
  }
  AB[0].artboardRect=keepR;
  if(!found)throw new Error("PAGE TOO BIG: a "+r(fw0/72)+" x "+r(fh0/72)+" in page does not fit on Illustrator's canvas (the limit is about 200 in / 5 m on a side). Build it as a 1:10 model with --model-scale 10, or split it into panels.");
  var dx=tcx-cx,dy=tcy-cy;
  if(Math.abs(dx)>0.01||Math.abs(dy)>0.01){
   var T0=app.getTranslationMatrix(dx,dy);
   doc.selection=null;app.executeMenuCommand('selectall');var sel0=doc.selection;
   for(var i=0;i<sel0.length;i++)sel0[i].transform(T0,true,true,true,true,1,Transformation.DOCUMENTORIGIN);
   doc.selection=null;
   for(var i=0;i<nAB;i++){var q=origR[i];origR[i]=[q[0]+dx,q[1]+dy,q[2]+dx,q[3]+dy];AB[i].artboardRect=origR[i];}
   art=[art[0]+dx,art[1]+dy,art[2]+dx,art[3]+dy];ref=[ref[0]+dx,ref[1]+dy,ref[2]+dx,ref[3]+dy];
  }
  centred=true;
 }
 var px=centred?tcx:ref[0],py=centred?tcy:ref[1];
 var tx=px+S*(ref[0]-px),ty=py+S*(ref[1]-py);
 // art that sits outside every artboard is cut off by the PDF
 var inAny=false;for(var i=0;i<nAB;i++){var R=origR[i];if(art[0]<R[2]&&art[2]>R[0]&&art[3]<R[1]&&art[1]>R[3])inAny=true;}
 if(!inAny)warn("the artwork is completely outside the artboard, so the PDF would be blank. Use --crop-to-art");
 else if(!CFG.cropToArt&&nAB==1){var R0=origR[0];var over=Math.max(R0[0]-art[0],art[2]-R0[2],art[3]-R0[3],R0[1]-art[1]);if(over>1)warn("artwork runs "+r(over)+" pt past the artboard; the PDF will cut it off at the artboard edge. Use --crop-to-art to print everything");}
 var strokeProbe=null,probeW=0;walkAll(doc,function(x){if(!strokeProbe&&x.typename=="PathItem"){try{if(x.stroked&&!x.clipping&&x.strokeWidth>0){strokeProbe=x;probeW=x.strokeWidth;}}catch(e){}}});
 if(Math.abs(S-1)>1e-9){
  var M=app.getTranslationMatrix(-px,-py);M=app.concatenateScaleMatrix(M,S*100,S*100);M=app.concatenateTranslationMatrix(M,px,py);
  doc.selection=null;app.executeMenuCommand('selectall');var sel=doc.selection;
  for(var i=0;i<sel.length;i++)sel[i].transform(M,true,true,true,true,S,Transformation.DOCUMENTORIGIN);
  doc.selection=null;
 }
 for(var i=0;i<nAB;i++){var R=origR[i];AB[i].artboardRect=[px+S*(R[0]-px),py+S*(R[1]-py),px+S*(R[2]-px),py+S*(R[3]-py)];}
 if(nAB==1){
  var rw=refW*S,rh=refH*S,nr;
  if(tgtW&&tgtH)nr=[tx-(tgtW-rw)/2,ty+(tgtH-rh)/2,tx+(tgtW+rw)/2,ty-(tgtH+rh)/2];
  else if(CFG.cropToArt)nr=[tx,ty,tx+rw,ty-rh];
  if(nr)AB[0].artboardRect=nr;
 }
 // prove the transform did what we asked: art must have moved/scaled exactly as predicted, strokes with it
 if(Math.abs(S-1)>1e-9){var a2=seenBounds(doc);var ex=[px+S*(art[0]-px),py+S*(art[1]-py),px+S*(art[2]-px),py+S*(art[3]-py)];var dev=Math.max(Math.abs(a2[0]-ex[0]),Math.abs(a2[1]-ex[1]),Math.abs(a2[2]-ex[2]),Math.abs(a2[3]-ex[3]));rep.changes.scaleDeviationPt=r(dev);if(dev>0.01*Math.max(rw||1,1)+1)warn("scaling check: artwork ended up "+r(dev)+" pt from where it should be");
  if(strokeProbe){try{rep.changes.strokeScaled=[r(probeW),r(strokeProbe.strokeWidth)];if(Math.abs(strokeProbe.strokeWidth-probeW*S)>0.01*probeW*S+0.001)warn("stroke widths did not scale with the artwork ("+r(probeW)+" pt -> "+r(strokeProbe.strokeWidth)+" pt)");}catch(e){}}}

 // ---- 5. colour -------------------------------------------------------------------------------
 step="recolor-find";
 var rcHits=[],rcCount=[];
 if(CFG.recolor&&CFG.recolor.length){
  for(var i=0;i<CFG.recolor.length;i++)rcCount.push(0);
  function near(c,rgb){return Math.abs(c.red-rgb[0])<=3&&Math.abs(c.green-rgb[1])<=3&&Math.abs(c.blue-rgb[2])<=3;}
  function which(c){if(c.typename!="RGBColor")return -1;for(var k=0;k<CFG.recolor.length;k++)if(near(c,CFG.recolor[k].rgb))return k;return -1;}
  walkAll(doc,function(x){try{
   if(x.typename=="PathItem"){if(x.filled){var a=which(x.fillColor);if(a>=0)rcHits.push([x,"fill",a]);}if(x.stroked){var b=which(x.strokeColor);if(b>=0)rcHits.push([x,"stroke",b]);}}
   else if(x.typename=="TextFrame"){var t=which(x.textRange.characterAttributes.fillColor);if(t>=0)rcHits.push([x,"text",t]);}
  }catch(e){}});
 }
  step="colour";
 if(CFG.cmyk&&doc.documentColorSpace==DocumentColorSpace.RGB){app.executeMenuCommand('doc-color-cmyk');rep.changes.cmykConverted=true;}
 step="recolor-apply";
 for(var i=0;i<rcHits.length;i++){try{var h=rcHits[i],cm=CFG.recolor[h[2]].cmyk,nc=new CMYKColor();nc.cyan=cm[0];nc.magenta=cm[1];nc.yellow=cm[2];nc.black=cm[3];
  if(h[1]=="fill")h[0].fillColor=nc;else if(h[1]=="stroke")h[0].strokeColor=nc;else h[0].textRange.characterAttributes.fillColor=nc;rcCount[h[2]]++;}catch(e){}}
 if(CFG.recolor&&CFG.recolor.length){for(var i=0;i<CFG.recolor.length;i++){if(rcCount[i]==0)warn("brand colour "+CFG.recolor[i].hex+" was not found in the artwork (gradients are not matched)");}rep.changes.recolored=rcCount;}
 var rgbLeft=0;walkAll(doc,function(x){if(x.typename=="PathItem"){try{if(x.filled&&x.fillColor.typename=="RGBColor")rgbLeft++;else if(x.stroked&&x.strokeColor.typename=="RGBColor")rgbLeft++;}catch(e){}}});
 rep.changes.rgbObjectsLeft=rgbLeft;
 if(CFG.cmyk&&rgbLeft)warn(rgbLeft+" object(s) are still RGB after conversion");

 // ---- 5b. move to the canvas the final size needs ---------------------------------------------
 if(SFT!=SF0){
  step="large canvas";
  for(var i=0;i<hiddenItems.length;i++){try{hiddenItems[i].note="vp_hidden";}catch(e){}}
  var R9=doc.artboards[0].artboardRect,isCmyk=doc.documentColorSpace==DocumentColorSpace.CMYK;
  var nd=transferToCanvas(doc,(R9[2]-R9[0])*SFT,(R9[1]-R9[3])*SFT,isCmyk,big);
  var k9=sfOf(nd);if(k9!=SFT)throw new Error("expected canvas scale "+SFT+" but got "+k9);
  var old=doc;doc=nd;old.close(SaveOptions.DONOTSAVECHANGES);app.activeDocument=doc;
  AB=doc.artboards;
  hiddenItems=[];walkAll(doc,function(x){try{if(x.note=="vp_hidden"){x.note="";hiddenItems.push(x);}}catch(e){}});
 }

 // ---- 6. tidy ---------------------------------------------------------------------------------
 step="tidy";
 try{doc.rasterEffectSettings.resolution=300;}catch(e){}
 var gone=0;for(var pass=0;pass<4;pass++){var eg=[];walkAll(doc,function(x){try{if(x.typename=="GroupItem"&&x.pageItems.length==0)eg.push(x);else if(x.typename=="TextFrame"&&x.contents==="")eg.push(x);}catch(e){}});if(!eg.length)break;for(var i=eg.length-1;i>=0;i--){try{eg[i].remove();gone++;}catch(e){}}}
 rep.changes.emptyRemoved=gone;
 if(doc.layers.length==1&&/^Layer \d+$/.test(doc.layers[0].name))doc.layers[0].name="Artwork";
 if(nAB==1&&/^Artboard \d+$/.test(AB[0].name))AB[0].name=CFG.base;
 for(var i=0;i<hiddenItems.length;i++){try{hiddenItems[i].hidden=true;}catch(e){}}
 lay=layersAll(doc);for(var i=0;i<lay.length&&i<layVis.length;i++){try{lay[i].visible=layVis[i];}catch(e){}}

 // ---- 7. editable master (.ai) ------------------------------------------------------------------
 step="master facts";rep.master=gatherFacts(doc);
 var missingFonts=CFG.missingFonts||[];
 if(CFG.aiText=="outline"){step="master outline text";var tf0=[];for(var i=0;i<doc.textFrames.length;i++)tf0.push(doc.textFrames[i]);for(var i=tf0.length-1;i>=0;i--){try{tf0[i].createOutline();}catch(e){}}}
 step="render master";
 doc.artboards.setActiveArtboardIndex(0);var AR=doc.artboards[0].artboardRect;exportPNG(doc,CFG.work+"/verify/master.png",1600/Math.max(AR[2]-AR[0],AR[1]-AR[3]));
 step="names";
 var UNIT={"in":72,"ft":864,"mm":72/25.4,"cm":72/2.54,"m":7200/2.54,"pt":1};
 function num(v){return String(Math.round(v*100)/100);}
 var fw=(AB[0].artboardRect[2]-AB[0].artboardRect[0])*sfOf(doc),fh=(AB[0].artboardRect[1]-AB[0].artboardRect[3])*sfOf(doc);
 var sizeTag=nAB==1?"_"+num(fw/UNIT[CFG.unit])+"x"+num(fh/UNIT[CFG.unit])+CFG.unit:"";
 CFG.aiPath=CFG.outDir+"/"+CFG.base+"_Editable.ai";
 CFG.pdfPath=CFG.outDir+"/"+CFG.base+sizeTag+"_PRINT.pdf";
 if(!CFG.overwrite){if(new File(CFG.aiPath).exists)throw new Error("OUTPUT EXISTS: "+CFG.aiPath);if(nAB==1&&new File(CFG.pdfPath).exists)throw new Error("OUTPUT EXISTS: "+CFG.pdfPath);}
 step="save ai";
 var ao=new IllustratorSaveOptions();ao.pdfCompatible=true;ao.embedICCProfile=true;ao.embedLinkedFiles=true;ao.compressed=true;try{ao.fontSubsetThreshold=100;}catch(e){}
 if(CFG.aiCompat){try{ao.compatibility=Compatibility["ILLUSTRATOR"+CFG.aiCompat];}catch(e){warn("unknown Illustrator version "+CFG.aiCompat);}}
 doc.saveAs(new File(CFG.aiPath),ao);
 rep.outputs.ai=CFG.aiPath;

 // ---- 8. print state: outline text, expand, outline strokes --------------------------------------
 step="outline text";
 var tf=[];for(var i=0;i<doc.textFrames.length;i++)tf.push(doc.textFrames[i]);
 var tdone=0,tfail=0;for(var i=tf.length-1;i>=0;i--){try{tf[i].createOutline();tdone++;}catch(e){tfail++;}}
 rep.changes.textOutlined=tdone;if(tfail)warn(tfail+" text frame(s) could not be outlined (locked or hidden); they stay live in the PDF only if their font is embedded.");
 step="symbols";
 var sy=[];walkAll(doc,function(x){if(x.typename=="SymbolItem")sy.push(x);});var sdone=0;for(var i=0;i<sy.length;i++){try{sy[i].breakLink();sdone++;}catch(e){}}rep.changes.symbolsExpanded=sdone;
 step="expand appearance";
 var rasterBefore=doc.rasterItems.length;
 try{doc.selection=null;app.executeMenuCommand('selectall');app.executeMenuCommand('expandStyle');app.redraw();doc.selection=null;}catch(e){warn("expand appearance failed: "+e.message);}
 rep.changes.effectsRasterised=Math.max(0,doc.rasterItems.length-rasterBefore);
 step="outline strokes";
 var keep=[];walkAll(doc,function(x){if(x.typename=="PathItem"){try{if(x.stroked&&!x.clipping&&(CFG.keepStrokes||isGradOrPattern(x.strokeColor)))keep.push(x);}catch(e){}}});
 var sb=0;walkAll(doc,function(x){if(x.typename=="PathItem"){try{if(x.stroked&&!x.clipping)sb++;}catch(e){}}});
 rep.changes.strokesBefore=sb;
 if(sb>keep.length){
  try{doc.selection=null;app.executeMenuCommand('selectall');for(var i=0;i<keep.length;i++){try{keep[i].selected=false;}catch(e){}}app.executeMenuCommand('OffsetPath v22');app.redraw();doc.selection=null;}catch(e){warn("outline strokes failed: "+e.message);}
 }
 var sl=0;walkAll(doc,function(x){if(x.typename=="PathItem"){try{if(x.stroked&&!x.clipping)sl++;}catch(e){}}});
 rep.changes.strokesLeft=sl;rep.changes.strokesOutlined=sb-sl;
 if(sl&&!CFG.keepStrokes)warn(sl+" stroke(s) left live because they use a gradient or pattern (outlining destroys the gradient). They print correctly; the PDF just isn't fully expanded there.");
 step="remove invisible";
 var del=[];walkAll(doc,function(x){try{if(x.typename=="PathItem"){if(!x.filled&&!x.stroked&&!x.clipping&&!x.guides&&x.parent.typename!="CompoundPathItem")del.push(x);}else if(x.typename=="TextFrame"&&x.contents==="")del.push(x);}catch(e){}});
 var rm=0;for(var i=del.length-1;i>=0;i--){try{del[i].remove();rm++;}catch(e){}}
 for(var pass=0;pass<6;pass++){var eg2=[];walkAll(doc,function(x){try{if(x.typename=="GroupItem"&&x.pageItems.length==0)eg2.push(x);}catch(e){}});if(!eg2.length)break;for(var i=eg2.length-1;i>=0;i--){try{eg2[i].remove();rm++;}catch(e){}}}
 rep.changes.invisibleRemoved=rm;
 step="print facts";rep.print=gatherFacts(doc);
 if(rep.print.plugin)warn(rep.print.plugin+" live effect/blend/envelope object(s) could not be expanded; they still print correctly.");
 if(rep.print.mesh)warn(rep.print.mesh+" gradient mesh object(s) kept (PDF supports them).");
 step="render print";
 exportPNG(doc,CFG.work+"/verify/print.png",1600/Math.max(AR[2]-AR[0],AR[1]-AR[3]));

 // ---- 9. print PDF ------------------------------------------------------------------------------
 step="save pdf";
 var po=new PDFSaveOptions();
 po.pDFPreset=CFG.pdfPreset;
 po.viewAfterSaving=false;po.preserveEditability=false;po.generateThumbnails=true;
 if(!CFG.downsample){try{po.colorDownsampling=0;po.grayscaleDownsampling=0;po.monochromeDownsampling=0;}catch(e){warn("could not turn off image downsampling");}}
 if(CFG.bleed>0){var bl=sfOf(doc)>1?Math.ceil(CFG.bleed/sfOf(doc)):CFG.bleed;   /* Large Canvas bleed is kept to whole units: round up, never short */po.bleedOffsetRect=[bl,bl,bl,bl];try{po.bleedLink=true;}catch(e){}}
 if(nAB>1){po.saveMultipleArtboards=true;po.artboardRange="";}
 doc.saveAs(new File(CFG.pdfPath),po);
 rep.outputs.pdf=CFG.pdfPath;
 rep.artboardsFinal=[];for(var i=0;i<doc.artboards.length;i++){var Q=doc.artboards[i].artboardRect;rep.artboardsFinal.push({name:doc.artboards[i].name,w:r((Q[2]-Q[0])*sfOf(doc)),h:r((Q[1]-Q[3])*sfOf(doc))});}
 writeText(CFG.work+"/build.json",toJSON(rep));
}catch(e){
 rep.error="at "+step+": "+e.message+" (line "+e.line+")";
 try{writeText(CFG.work+"/build.json",toJSON(rep));}catch(e3){}
 return "ERROR "+rep.error;
}
finally{if(doc){try{doc.close(SaveOptions.DONOTSAVECHANGES);}catch(e2){}}app.userInteractionLevel=UserInteractionLevel.DISPLAYALERTS;}
return "OK";
})();
