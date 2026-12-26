import AppKit

let svgSize = 1024.0
let target = URL(fileURLWithPath: CommandLine.arguments[1])
let iconSizes: [(Int, String)] = [
    (16, "16x16"), (32, "16x16@2x"), (32, "32x32"), (64, "32x32@2x"),
    (128, "128x128"), (256, "128x128@2x"), (256, "256x256"), (512, "256x256@2x"),
    (512, "512x512"), (1024, "512x512@2x")
]

func drawIcon() {
    let bounds = NSRect(x: 94, y: 94, width: 836, height: 836)
    let tile = NSBezierPath(roundedRect: bounds, xRadius: 190, yRadius: 190)
    NSGraphicsContext.saveGraphicsState()
    let shadow = NSShadow()
    shadow.shadowOffset = NSSize(width: 0, height: -19)
    shadow.shadowBlurRadius = 28
    shadow.shadowColor = NSColor(srgbRed: 0.23, green: 0.12, blue: 0.46, alpha: 0.31)
    shadow.set()
    NSColor(srgbRed: 0.42, green: 0.25, blue: 0.79, alpha: 1).setFill()
    tile.fill()
    NSGraphicsContext.restoreGraphicsState()
    NSGradient(starting: NSColor(srgbRed: 0.42, green: 0.21, blue: 0.79, alpha: 1),
               ending: NSColor(srgbRed: 0.65, green: 0.46, blue: 0.97, alpha: 1))?
        .draw(in: tile, angle: 70)
    NSColor.white.withAlphaComponent(0.33).setStroke()
    tile.lineWidth = 5
    tile.stroke()

    NSColor.white.setStroke()
    let calendar = NSBezierPath(roundedRect: NSRect(x: 287, y: 285, width: 450, height: 416), xRadius: 87, yRadius: 87)
    calendar.lineWidth = 38
    calendar.stroke()
    let bindings = NSBezierPath()
    bindings.lineWidth = 36
    bindings.lineCapStyle = .round
    bindings.move(to: NSPoint(x: 407, y: 650))
    bindings.line(to: NSPoint(x: 407, y: 753))
    bindings.move(to: NSPoint(x: 617, y: 650))
    bindings.line(to: NSPoint(x: 617, y: 753))
    bindings.move(to: NSPoint(x: 310, y: 567))
    bindings.line(to: NSPoint(x: 714, y: 567))
    bindings.stroke()

    for row in 0..<2 {
        for column in 0..<3 {
            let dot = NSBezierPath(roundedRect: NSRect(x: 372 + column * 111, y: 360 + row * 97, width: 56, height: 49),
                                xRadius: 14, yRadius: 14)
            NSColor.white.withAlphaComponent(column == 1 && row == 0 ? 1 : 0.64).setFill()
            dot.fill()
        }
    }
}

for (pixels, suffix) in iconSizes {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: pixels, pixelsHigh: pixels,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
        bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let transform = NSAffineTransform()
    transform.scale(by: Double(pixels) / svgSize)
    transform.concat()
    drawIcon()
    NSGraphicsContext.restoreGraphicsState()
    try rep.representation(using: .png, properties: [:])!
        .write(to: target.appendingPathComponent("icon_" + suffix + ".png"))
}
