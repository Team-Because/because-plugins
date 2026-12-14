// Read-only: open the source, report facts, render it. Never saves.
(function(){
app.userInteractionLevel=UserInteractionLevel.DONTDISPLAYALERTS;
var doc=null,step="open",rep={};
try{
 doc=openSource(CFG);
 step="facts";rep=gatherFacts(doc);
 rep.sourceName=CFG.sourceName;
 rep.fontCheck=CFG.fontFamilies&&CFG.fontFamilies.length?fontCheck(CFG.fontFamilies):[];
 step="render";
 if(rep.art){var a=rep.art,w=a[2]-a[0],h=a[1]-a[3];var px=1600/Math.max(w,h);rep.art_scale=sfOf(doc);
  // render the painted area, not the artboard, so art outside the artboard is still visible
  var keep=doc.artboards[0].artboardRect;doc.artboards[0].artboardRect=[a[0]-4,a[1]+4,a[2]+4,a[3]-4];doc.artboards.setActiveArtboardIndex(0);
  try{exportPNG(doc,CFG.work+"/inspect/source_art.png",px);}catch(e){rep.renderError=String(e);}
  doc.artboards[0].artboardRect=keep;}
 try{doc.artboards.setActiveArtboardIndex(0);exportPNG(doc,CFG.work+"/inspect/source_artboard.png",1600*sfOf(doc)/Math.max(rep.artboards[0].w,rep.artboards[0].h));}catch(e){rep.renderError2=String(e);}
 writeText(CFG.work+"/inspect/report.json",toJSON(rep));
}catch(e){return "ERROR at "+step+": "+e.message+" (line "+e.line+")";}
finally{if(doc){try{doc.close(SaveOptions.DONOTSAVECHANGES);}catch(e2){}}app.userInteractionLevel=UserInteractionLevel.DISPLAYALERTS;}
return "OK";
})();
