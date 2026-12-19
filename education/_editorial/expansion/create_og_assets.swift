// Original text-and-shape assets for Jaemi Education. Run on the owner's Mac only when changing the brand card.
// Committed PNGs are static build inputs; Linux CI does not need AppKit or fonts.
import AppKit
import Foundation
let out = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "education/og"
try FileManager.default.createDirectory(atPath: out, withIntermediateDirectories: true)
func drawText(_ text:String,_ x:CGFloat,_ y:CGFloat,_ width:CGFloat,_ size:CGFloat,_ bold:Bool,_ color:NSColor) {
 let font = bold ? NSFont.boldSystemFont(ofSize:size) : NSFont.systemFont(ofSize:size)
 let style=NSMutableParagraphStyle();style.lineBreakMode = .byWordWrapping
 (text as NSString).draw(in:NSRect(x:x,y:y,width:width,height:size*1.6),withAttributes:[.font:font,.foregroundColor:color,.paragraphStyle:style])
}
for lang in ["en","zh"] {
 let bitmap=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:1200,pixelsHigh:630,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
 NSGraphicsContext.saveGraphicsState();NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:bitmap)
 NSColor(calibratedRed:15/255,green:34/255,blue:64/255,alpha:1).setFill();NSRect(x:0,y:0,width:1200,height:630).fill()
 let mint=NSColor(calibratedRed:91/255,green:228/255,blue:155/255,alpha:1)
 mint.setFill();NSBezierPath(roundedRect:NSRect(x:76,y:486,width:1048,height:5),xRadius:2,yRadius:2).fill()
 drawText("Jaemi Education",76,520,1048,38,true,mint)
 drawText(lang=="en" ? "Knowledge. Skills." : "知識 · 技能",76,340,1048,76,true,.white)
 drawText(lang=="en" ? "Your next step." : "搵到你嘅下一步。",76,236,1048,76,true,.white)
 drawText(lang=="en" ? "Step-by-step practical guides" : "實用指南，一步步學識。",80,143,1036,32,false,NSColor(calibratedRed:220/255,green:230/255,blue:243/255,alpha:1))
 drawText("jaemispace.com/education",80,56,1036,25,false,mint)
 NSGraphicsContext.restoreGraphicsState()
 let data=bitmap.representation(using:.png,properties:[:])!;try data.write(to:URL(fileURLWithPath:out+"/knowledge-guides-"+lang+".png"))
 print(lang,data.count)
}
