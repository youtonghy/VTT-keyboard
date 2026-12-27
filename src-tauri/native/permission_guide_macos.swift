import ApplicationServices
import AppKit
import AVFoundation
import CoreGraphics
import Foundation

public typealias PermissionGuideStatusCallback = @convention(c) (Int32, Int32) -> Void
private var permissionGuideStatusCallback: PermissionGuideStatusCallback?

private enum PermissionGuideKind: Int32 {
    case accessibility = 0
    case microphone = 1

    init(rawValue: Int32) {
        self = rawValue == 1 ? .microphone : .accessibility
    }

    var settingsURLString: String {
        switch self {
        case .accessibility:
            return "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"
        case .microphone:
            return "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone"
        }
    }

    var isApproved: Bool {
        switch self {
        case .accessibility:
            return AXIsProcessTrusted()
        case .microphone:
            if #available(macOS 10.14, *) {
                return AVCaptureDevice.authorizationStatus(for: .audio) == .authorized
            }
            return true
        }
    }
}

private struct PermissionGuideConfig {
    let kind: PermissionGuideKind
    let draggable: Bool
    let title: String
    let body: String
    let dragHint: String
    let revealLabel: String
    let closeLabel: String
}

private func currentAppDragURL() -> URL {
    let bundleURL = Bundle.main.bundleURL
    if bundleURL.pathExtension.caseInsensitiveCompare("app") == .orderedSame {
        return bundleURL
    }
    return Bundle.main.executableURL ?? bundleURL
}

private final class DraggableAppCardView: NSView, NSDraggingSource {
    private let appURL: URL
    private let appIcon: NSImage
    private let appDisplayName: String
    private var dragHint: String

    private var isHovered = false
    private var isPressed = false
    private var dragStarted = false
    private var mouseDownPoint = NSPoint.zero
    private var trackingAreaRef: NSTrackingArea?

    init(appURL: URL, dragHint: String) {
        self.appURL = appURL
        self.appIcon = NSWorkspace.shared.icon(forFile: appURL.path)
        self.appDisplayName = appURL.lastPathComponent
        self.dragHint = dragHint
        super.init(frame: .zero)
        wantsLayer = true
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    func update(dragHint: String) {
        self.dragHint = dragHint
        needsDisplay = true
    }

    override var isOpaque: Bool { false }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool {
        true
    }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        if let existing = trackingAreaRef {
            removeTrackingArea(existing)
        }
        let area = NSTrackingArea(
            rect: bounds,
            options: [.mouseEnteredAndExited, .activeAlways, .inVisibleRect],
            owner: self,
            userInfo: nil
        )
        addTrackingArea(area)
        trackingAreaRef = area
    }

    override func mouseEntered(with event: NSEvent) {
        isHovered = true
        NSCursor.openHand.set()
        needsDisplay = true
    }

    override func mouseExited(with event: NSEvent) {
        isHovered = false
        if !isPressed {
            NSCursor.arrow.set()
        }
        needsDisplay = true
    }

    override func mouseDown(with event: NSEvent) {
        mouseDownPoint = convert(event.locationInWindow, from: nil)
        isPressed = true
        dragStarted = false
        NSCursor.closedHand.set()
        needsDisplay = true
    }

    override func mouseDragged(with event: NSEvent) {
        guard !dragStarted else {
            return
        }
        let current = convert(event.locationInWindow, from: nil)
        let dx = current.x - mouseDownPoint.x
        let dy = current.y - mouseDownPoint.y
        guard hypot(dx, dy) >= 3.0 else {
            return
        }

        dragStarted = true
        let draggingItem = NSDraggingItem(pasteboardWriter: appURL as NSURL)
        let iconSize = NSSize(width: 56.0, height: 56.0)
        let dragImage = (appIcon.copy() as? NSImage) ?? appIcon
        dragImage.size = iconSize
        let dragRect = NSRect(
            x: current.x - iconSize.width / 2.0,
            y: current.y - iconSize.height / 2.0,
            width: iconSize.width,
            height: iconSize.height
        )
        draggingItem.setDraggingFrame(dragRect, contents: dragImage)
        beginDraggingSession(with: [draggingItem], event: event, source: self)
    }

    override func mouseUp(with event: NSEvent) {
        isPressed = false
        dragStarted = false
        if isHovered {
            NSCursor.openHand.set()
        } else {
            NSCursor.arrow.set()
        }
        needsDisplay = true
    }

    func draggingSession(
        _ session: NSDraggingSession,
        sourceOperationMaskFor context: NSDraggingContext
    ) -> NSDragOperation {
        [.copy, .link, .generic]
    }

    func draggingSession(
        _ session: NSDraggingSession,
        endedAt screenPoint: NSPoint,
        operation: NSDragOperation
    ) {
        isPressed = false
        dragStarted = false
        NSCursor.arrow.set()
        needsDisplay = true
    }

    override func draw(_ dirtyRect: NSRect) {
        super.draw(dirtyRect)

        let cardRect = bounds.insetBy(dx: 1.0, dy: 1.0)
        let path = NSBezierPath(roundedRect: cardRect, xRadius: 12.0, yRadius: 12.0)

        let fillColor: NSColor = if isPressed {
            NSColor.controlAccentColor.withAlphaComponent(0.16)
        } else if isHovered {
            NSColor.controlAccentColor.withAlphaComponent(0.10)
        } else {
            NSColor.labelColor.withAlphaComponent(0.04)
        }
        fillColor.setFill()
        path.fill()

        let strokeColor: NSColor = isHovered || isPressed
            ? NSColor.controlAccentColor.withAlphaComponent(0.65)
            : NSColor.separatorColor
        strokeColor.setStroke()
        path.lineWidth = 1.25
        let dash: [CGFloat] = [4.0, 3.0]
        path.setLineDash(dash, count: dash.count, phase: 0)
        path.stroke()

        let iconSize: CGFloat = 46.0
        let iconRect = NSRect(
            x: (bounds.width - iconSize) / 2.0,
            y: bounds.height - iconSize - 16.0,
            width: iconSize,
            height: iconSize
        )
        appIcon.draw(in: iconRect)

        let nameStyle = NSMutableParagraphStyle()
        nameStyle.alignment = .center
        nameStyle.lineBreakMode = .byTruncatingMiddle
        let nameAttrs: [NSAttributedString.Key: Any] = [
            .font: NSFont.systemFont(ofSize: 11.0, weight: .semibold),
            .foregroundColor: NSColor.labelColor,
            .paragraphStyle: nameStyle,
        ]
        let nameRect = NSRect(x: 6.0, y: 26.0, width: bounds.width - 12.0, height: 15.0)
        (appDisplayName as NSString).draw(in: nameRect, withAttributes: nameAttrs)

        let hintStyle = NSMutableParagraphStyle()
        hintStyle.alignment = .center
        hintStyle.lineBreakMode = .byTruncatingTail
        let hintAttrs: [NSAttributedString.Key: Any] = [
            .font: NSFont.systemFont(ofSize: 10.0, weight: .medium),
            .foregroundColor: isHovered ? NSColor.controlAccentColor : NSColor.secondaryLabelColor,
            .paragraphStyle: hintStyle,
        ]
        let hintRect = NSRect(x: 6.0, y: 9.0, width: bounds.width - 12.0, height: 14.0)
        (dragHint as NSString).draw(in: hintRect, withAttributes: hintAttrs)
    }
}

private final class NonActivatingClickButton: NSButton {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool {
        true
    }
}

private final class PermissionGuideContentView: NSVisualEffectView {
    private let appURL = currentAppDragURL()
    private var draggableCard: DraggableAppCardView?
    private let staticIconView = NSImageView()
    private let titleLabel = NSTextField(wrappingLabelWithString: "")
    private let bodyLabel = NSTextField(wrappingLabelWithString: "")
    private let revealButton = NonActivatingClickButton()
    private let closeButton = NonActivatingClickButton()
    private let onReveal: () -> Void
    private let onClose: () -> Void

    init(frame: NSRect, onReveal: @escaping () -> Void, onClose: @escaping () -> Void) {
        self.onReveal = onReveal
        self.onClose = onClose
        super.init(frame: frame)

        material = .popover
        blendingMode = .behindWindow
        state = .active
        wantsLayer = true
        layer?.cornerRadius = 16.0
        layer?.masksToBounds = true
        layer?.borderWidth = 1.0
        layer?.borderColor = NSColor.separatorColor.cgColor

        setupSubviews()
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool {
        true
    }

    override func viewDidChangeEffectiveAppearance() {
        super.viewDidChangeEffectiveAppearance()
        layer?.borderColor = NSColor.separatorColor.cgColor
    }

    private func setupSubviews() {
        let card = DraggableAppCardView(appURL: appURL, dragHint: "")
        addSubview(card)
        draggableCard = card

        staticIconView.image = NSWorkspace.shared.icon(forFile: appURL.path)
        staticIconView.imageScaling = .scaleProportionallyUpOrDown
        addSubview(staticIconView)

        titleLabel.font = NSFont.systemFont(ofSize: 13.5, weight: .semibold)
        titleLabel.textColor = NSColor.labelColor
        titleLabel.maximumNumberOfLines = 2
        titleLabel.isSelectable = false
        addSubview(titleLabel)

        bodyLabel.font = NSFont.systemFont(ofSize: 12.0, weight: .regular)
        bodyLabel.textColor = NSColor.secondaryLabelColor
        bodyLabel.maximumNumberOfLines = 4
        bodyLabel.isSelectable = false
        addSubview(bodyLabel)

        revealButton.bezelStyle = .inline
        revealButton.isBordered = true
        revealButton.font = NSFont.systemFont(ofSize: 11.5, weight: .medium)
        revealButton.target = self
        revealButton.action = #selector(handleRevealClicked)
        addSubview(revealButton)

        closeButton.bezelStyle = .circular
        closeButton.isBordered = false
        closeButton.title = "✕"
        closeButton.font = NSFont.systemFont(ofSize: 12.0, weight: .medium)
        closeButton.contentTintColor = NSColor.secondaryLabelColor
        closeButton.target = self
        closeButton.action = #selector(handleCloseClicked)
        addSubview(closeButton)
    }

    func apply(config: PermissionGuideConfig) {
        draggableCard?.isHidden = !config.draggable
        draggableCard?.update(dragHint: config.dragHint)
        staticIconView.isHidden = config.draggable

        titleLabel.stringValue = config.title
        bodyLabel.stringValue = config.body
        revealButton.title = config.revealLabel
        closeButton.toolTip = config.closeLabel
        closeButton.setAccessibilityLabel(config.closeLabel)

        needsLayout = true
        layoutSubtreeIfNeeded()
    }

    override func layout() {
        super.layout()

        let pad: CGFloat = 14.0
        let closeSize: CGFloat = 24.0
        closeButton.frame = NSRect(
            x: bounds.width - pad - closeSize + 4.0,
            y: bounds.height - pad - closeSize + 4.0,
            width: closeSize,
            height: closeSize
        )

        let leftX = pad
        let textStartX: CGFloat
        if let card = draggableCard, !card.isHidden {
            let cardWidth: CGFloat = 114.0
            let cardHeight = bounds.height - pad * 2.0
            card.frame = NSRect(x: leftX, y: pad, width: cardWidth, height: cardHeight)
            textStartX = card.frame.maxX + 14.0
        } else {
            let iconSize: CGFloat = 46.0
            staticIconView.frame = NSRect(
                x: leftX + 2.0,
                y: (bounds.height - iconSize) / 2.0,
                width: iconSize,
                height: iconSize
            )
            textStartX = staticIconView.frame.maxX + 14.0
        }

        let textWidth = max(120.0, closeButton.frame.minX - textStartX - 6.0)
        let fullTextWidth = max(120.0, bounds.width - textStartX - pad)

        let titleHeight: CGFloat = 20.0
        titleLabel.frame = NSRect(
            x: textStartX,
            y: bounds.height - pad - titleHeight,
            width: textWidth,
            height: titleHeight
        )

        let revealHeight: CGFloat = 22.0
        revealButton.sizeToFit()
        let revealWidth = max(84.0, revealButton.frame.width + 14.0)
        revealButton.frame = NSRect(
            x: textStartX,
            y: pad,
            width: revealWidth,
            height: revealHeight
        )

        let bodyBottom = revealButton.frame.maxY + 6.0
        let bodyTop = titleLabel.frame.minY - 4.0
        bodyLabel.frame = NSRect(
            x: textStartX,
            y: bodyBottom,
            width: fullTextWidth,
            height: max(20.0, bodyTop - bodyBottom)
        )
    }

    @objc private func handleRevealClicked() {
        onReveal()
    }

    @objc private func handleCloseClicked() {
        onClose()
    }
}

private final class PermissionGuideController {
    static let shared = PermissionGuideController()

    private let systemSettingsBundleId = "com.apple.systempreferences"
    private let draggableSize = NSSize(width: 472.0, height: 140.0)
    private let compactSize = NSSize(width: 420.0, height: 118.0)
    private let verticalGap: CGFloat = 12.0
    private let screenInset: CGFloat = 12.0
    private let settingsLaunchGraceSeconds: TimeInterval = 5.0

    private var panel: NSPanel?
    private var contentView: PermissionGuideContentView?
    private var config: PermissionGuideConfig?
    private var pollTimer: Timer?
    private var shownAt = Date.distantPast
    private var initiallyApproved = false
    private var seenSettingsWindow = false
    private var lastSettingsRect: NSRect?
    private var visible = false

    func openSystemSettings(kind: PermissionGuideKind) {
        performOnMain {
            guard let url = URL(string: kind.settingsURLString) else {
                return
            }
            NSWorkspace.shared.open(url)
        }
    }

    func show(config: PermissionGuideConfig) {
        performOnMain {
            self.config = config
            self.shownAt = Date()
            self.initiallyApproved = config.kind.isApproved
            self.seenSettingsWindow = false
            self.lastSettingsRect = nil

            let targetSize = config.draggable ? self.draggableSize : self.compactSize
            self.createPanelIfNeeded(size: targetSize)

            guard let panel = self.panel, let contentView = self.contentView else {
                return
            }

            contentView.apply(config: config)
            let frame = self.computePanelFrame(size: targetSize, settingsRect: self.findSystemSettingsRect())
            panel.setFrame(frame, display: true)
            contentView.frame = NSRect(origin: .zero, size: frame.size)
            panel.orderFrontRegardless()
            self.visible = true

            self.startPolling()
        }
    }

    func hide() {
        performOnMain {
            self.stopPolling()
            self.panel?.orderOut(nil)
            self.visible = false
            self.lastSettingsRect = nil
            self.seenSettingsWindow = false
        }
    }

    func cleanup() {
        performOnMain {
            self.stopPolling()
            self.panel?.close()
            self.panel = nil
            self.contentView = nil
            self.config = nil
            self.visible = false
        }
    }

    private func createPanelIfNeeded(size: NSSize) {
        if panel != nil {
            return
        }

        _ = NSApplication.shared

        let initialFrame = NSRect(origin: .zero, size: size)
        let newPanel = NSPanel(
            contentRect: initialFrame,
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        newPanel.backgroundColor = .clear
        newPanel.isOpaque = false
        newPanel.hasShadow = true
        newPanel.hidesOnDeactivate = false
        newPanel.isReleasedWhenClosed = false
        newPanel.isMovableByWindowBackground = true
        newPanel.level = .floating
        newPanel.collectionBehavior = [
            .moveToActiveSpace,
            .fullScreenAuxiliary,
            .ignoresCycle,
        ]

        let view = PermissionGuideContentView(
            frame: initialFrame,
            onReveal: { [weak self] in
                self?.revealCurrentAppInFinder()
            },
            onClose: { [weak self] in
                self?.hide()
            }
        )
        newPanel.contentView = view

        panel = newPanel
        contentView = view
    }

    private func startPolling() {
        stopPolling()
        let timer = Timer(timeInterval: 0.35, repeats: true) { [weak self] _ in
            self?.tick()
        }
        RunLoop.main.add(timer, forMode: .common)
        pollTimer = timer
    }

    private func stopPolling() {
        pollTimer?.invalidate()
        pollTimer = nil
    }

    private func tick() {
        guard visible, let config, let panel, let contentView else {
            stopPolling()
            return
        }

        // 未授权态进入引导后，一旦检测到权限已获批，通知 Rust/前端并自动收起浮窗
        if !initiallyApproved && config.kind.isApproved {
            permissionGuideStatusCallback?(config.kind.rawValue, 1)
            hide()
            return
        }

        let settingsRect = findSystemSettingsRect()
        if let settingsRect {
            seenSettingsWindow = true
            let shouldReposition = lastSettingsRect.map { !rectsNearlyEqual($0, settingsRect) } ?? true
            if shouldReposition {
                lastSettingsRect = settingsRect
                let size = config.draggable ? draggableSize : compactSize
                let nextFrame = computePanelFrame(size: size, settingsRect: settingsRect)
                panel.setFrame(nextFrame, display: true, animate: false)
                contentView.frame = NSRect(origin: .zero, size: nextFrame.size)
            }
            if !panel.isVisible {
                panel.orderFrontRegardless()
            }
            return
        }

        // 系统设置窗口关闭后自动隐藏浮窗（保留冷启动宽限期）
        let elapsed = Date().timeIntervalSince(shownAt)
        if seenSettingsWindow || elapsed > settingsLaunchGraceSeconds {
            let running = NSRunningApplication.runningApplications(
                withBundleIdentifier: systemSettingsBundleId
            )
            if running.isEmpty || seenSettingsWindow {
                hide()
            }
        }
    }

    private func revealCurrentAppInFinder() {
        let appURL = currentAppDragURL()
        NSWorkspace.shared.activateFileViewerSelecting([appURL])
    }

    /// 通过 CGWindowListCopyWindowInfo 按系统设置 PID 查找主窗口在 AppKit 坐标系下的位置（无需录屏权限）。
    private func findSystemSettingsRect() -> NSRect? {
        let apps = NSRunningApplication.runningApplications(
            withBundleIdentifier: systemSettingsBundleId
        )
        let pids = Set(apps.map(\.processIdentifier))
        guard !pids.isEmpty else {
            return nil
        }

        let options: CGWindowListOption = [.optionOnScreenOnly, .excludeDesktopElements]
        guard let windowList = CGWindowListCopyWindowInfo(options, kCGNullWindowID) as? [[String: Any]] else {
            return nil
        }

        let primaryHeight = NSScreen.screens.first?.frame.height ?? 900.0
        var bestRect: NSRect?
        var bestArea: CGFloat = 0.0

        for entry in windowList {
            guard let ownerPID = entry[kCGWindowOwnerPID as String] as? pid_t,
                  pids.contains(ownerPID)
            else {
                continue
            }

            let layer = entry[kCGWindowLayer as String] as? Int ?? 0
            guard layer == 0 else {
                continue
            }

            guard let boundsDict = entry[kCGWindowBounds as String] as? NSDictionary,
                  let cgRect = CGRect(dictionaryRepresentation: boundsDict)
            else {
                continue
            }

            guard cgRect.width >= 300.0, cgRect.height >= 240.0 else {
                continue
            }

            let area = cgRect.width * cgRect.height
            if area > bestArea {
                bestArea = area
                bestRect = NSRect(
                    x: cgRect.origin.x,
                    y: primaryHeight - cgRect.origin.y - cgRect.height,
                    width: cgRect.width,
                    height: cgRect.height
                )
            }
        }

        return bestRect
    }

    private func computePanelFrame(size: NSSize, settingsRect: NSRect?) -> NSRect {
        let screen = screenFor(rect: settingsRect) ?? NSScreen.main ?? NSScreen.screens.first
        let visible = screen?.visibleFrame ?? NSRect(x: 0.0, y: 0.0, width: 1440.0, height: 900.0)

        let desiredX: CGFloat
        let desiredY: CGFloat
        if let settingsRect {
            desiredX = settingsRect.midX - size.width / 2.0
            desiredY = settingsRect.minY - verticalGap - size.height
        } else {
            desiredX = visible.midX - size.width / 2.0
            desiredY = visible.minY + 48.0
        }

        let minX = visible.minX + screenInset
        let maxX = max(minX, visible.maxX - size.width - screenInset)
        let clampedX = min(max(desiredX, minX), maxX)

        let minY = visible.minY + screenInset
        let maxY = max(minY, visible.maxY - size.height - screenInset)
        let clampedY = min(max(desiredY, minY), maxY)

        return NSRect(x: round(clampedX), y: round(clampedY), width: size.width, height: size.height)
    }

    private func screenFor(rect: NSRect?) -> NSScreen? {
        guard let rect else {
            let mouse = NSEvent.mouseLocation
            return NSScreen.screens.first { NSMouseInRect(mouse, $0.frame, false) }
        }
        let center = NSPoint(x: rect.midX, y: rect.midY)
        return NSScreen.screens.first { NSMouseInRect(center, $0.frame, false) }
    }

    private func rectsNearlyEqual(_ a: NSRect, _ b: NSRect) -> Bool {
        abs(a.origin.x - b.origin.x) < 1.0 &&
            abs(a.origin.y - b.origin.y) < 1.0 &&
            abs(a.size.width - b.size.width) < 1.0 &&
            abs(a.size.height - b.size.height) < 1.0
    }

    private func performOnMain(_ block: @escaping () -> Void) {
        if Thread.isMainThread {
            block()
        } else {
            DispatchQueue.main.async(execute: block)
        }
    }
}

@_cdecl("macos_open_permission_settings")
public func macos_open_permission_settings(_ permissionKind: Int32) {
    PermissionGuideController.shared.openSystemSettings(
        kind: PermissionGuideKind(rawValue: permissionKind)
    )
}

@_cdecl("macos_permission_guide_show")
public func macos_permission_guide_show(
    _ permissionKind: Int32,
    _ draggable: Int32,
    _ titlePointer: UnsafePointer<CChar>?,
    _ bodyPointer: UnsafePointer<CChar>?,
    _ dragHintPointer: UnsafePointer<CChar>?,
    _ revealLabelPointer: UnsafePointer<CChar>?,
    _ closeLabelPointer: UnsafePointer<CChar>?
) {
    let config = PermissionGuideConfig(
        kind: PermissionGuideKind(rawValue: permissionKind),
        draggable: draggable != 0,
        title: titlePointer.map { String(cString: $0) } ?? "",
        body: bodyPointer.map { String(cString: $0) } ?? "",
        dragHint: dragHintPointer.map { String(cString: $0) } ?? "",
        revealLabel: revealLabelPointer.map { String(cString: $0) } ?? "",
        closeLabel: closeLabelPointer.map { String(cString: $0) } ?? ""
    )
    PermissionGuideController.shared.show(config: config)
}

@_cdecl("macos_permission_guide_hide")
public func macos_permission_guide_hide() {
    PermissionGuideController.shared.hide()
}

@_cdecl("macos_permission_guide_cleanup")
public func macos_permission_guide_cleanup() {
    PermissionGuideController.shared.cleanup()
}

@_cdecl("macos_permission_guide_set_status_callback")
public func macos_permission_guide_set_status_callback(
    _ callback: PermissionGuideStatusCallback?
) {
    permissionGuideStatusCallback = callback
}
