import ApplicationServices
import AppKit
import Foundation

private struct RawAxContextPayload: Encodable {
    let supported: Bool
    let permissionGranted: Bool
    let skippedReason: String?
    let appName: String
    let bundleId: String
    let pid: Int32
    let windowTitle: String
    let documentUrl: String
    let focusedRole: String
    let focusedSubrole: String
    let focusedLabel: String
    let focusedPlaceholder: String
    let selectedText: String
    let textBeforeCursor: String
    let textAfterCursor: String
    let nearbyTexts: [String]
    let mainContentTexts: [String]
    let maxDepthLevel: String
    let elapsedMs: Int
    let visitedNodes: Int
    let timedOut: Bool
    let manualAccessibilityEnabled: Bool
}

private struct TextSnippetCandidate {
    let text: String
    let frame: CGRect?
    let distance: CGFloat
    let order: Int
}

private let builtInSensitiveBundleIds: Set<String> = [
    "com.agilebits.onepassword7",
    "com.1password.1password",
    "com.1password.1password-osx",
    "com.bitwarden.desktop",
    "com.apple.keychainaccess",
    "com.apple.passwords",
    "org.keepassxc.keepassxc",
    "com.lastpass.lastpass",
    "com.dashlane.dashlane",
    "com.enpass.enpass",
]

private let ignoredContainerRoles: Set<String> = [
    "AXMenuBar",
    "AXMenu",
    "AXMenuItem",
    "AXToolbar",
    "AXScrollBar",
    "AXGrowArea",
    "AXRuler",
    "AXDrawer",
    "AXMatte",
]

private let textBearingRoles: Set<String> = [
    "AXStaticText",
    "AXTextField",
    "AXTextArea",
    "AXComboBox",
    "AXSearchField",
    "AXHeading",
    "AXLink",
    "AXCell",
    "AXParagraph",
    "AXValueIndicator",
    "AXPopUpButton",
    "AXRadioButton",
    "AXCheckBox",
]

private let chromiumLikeBundleHints: [String] = [
    "chrome",
    "chromium",
    "electron",
    "vscode",
    "cursor",
    "antigravity",
    "helium",
    "arc",
    "brave",
    "edge",
    "opera",
    "vivaldi",
    "slack",
    "discord",
    "signal",
    "notion",
    "obsidian",
    "lark",
    "feishu",
    "linear",
    "figma",
]

private final class AxCaptureSession {
    let includeMainContent: Bool
    let maxContextChars: Int
    let startTime: Date
    let deadline: Date
    let ipcTimeoutSeconds: Float = 0.06
    let maxNodes: Int = 300
    let maxDepth: Int = 10

    var visitedNodes: Int = 0
    var timedOut: Bool = false
    var manualAccessibilityEnabled: Bool = false

    init(includeMainContent: Bool, maxContextChars: Int, timeoutMs: Int) {
        self.includeMainContent = includeMainContent
        self.maxContextChars = max(300, min(maxContextChars, 8000))
        let clampedTimeoutMs = max(80, min(timeoutMs, 1000))
        let now = Date()
        self.startTime = now
        self.deadline = now.addingTimeInterval(Double(clampedTimeoutMs) / 1000.0)
    }

    func elapsedMs() -> Int {
        max(0, Int(Date().timeIntervalSince(startTime) * 1000.0))
    }

    func canContinue() -> Bool {
        if visitedNodes >= maxNodes {
            return false
        }
        if Date() >= deadline {
            timedOut = true
            return false
        }
        return true
    }

    func capture() -> RawAxContextPayload {
        guard AXIsProcessTrusted() else {
            return emptyPayload(
                permissionGranted: false,
                skippedReason: "accessibility_denied"
            )
        }

        guard let frontmostApp = NSWorkspace.shared.frontmostApplication else {
            return emptyPayload(
                permissionGranted: true,
                skippedReason: "no_frontmost_app"
            )
        }

        let pid = frontmostApp.processIdentifier
        let appName = (frontmostApp.localizedName ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let bundleId = (frontmostApp.bundleIdentifier ?? "").trimmingCharacters(in: .whitespacesAndNewlines)

        if pid == ProcessInfo.processInfo.processIdentifier {
            return emptyPayload(
                permissionGranted: true,
                skippedReason: "self_app",
                appName: appName,
                bundleId: bundleId,
                pid: pid
            )
        }

        if builtInSensitiveBundleIds.contains(bundleId.lowercased()) {
            return emptyPayload(
                permissionGranted: true,
                skippedReason: "sensitive_app",
                appName: appName,
                bundleId: bundleId,
                pid: pid
            )
        }

        let systemWide = AXUIElementCreateSystemWide()
        AXUIElementSetMessagingTimeout(systemWide, ipcTimeoutSeconds)

        let appElement = AXUIElementCreateApplication(pid)
        AXUIElementSetMessagingTimeout(appElement, ipcTimeoutSeconds)

        var focusedWindow = copyElementAttribute(appElement, kAXFocusedWindowAttribute as CFString)
            ?? copyElementAttribute(appElement, kAXMainWindowAttribute as CFString)
        var focusedElement = copyElementAttribute(appElement, kAXFocusedUIElementAttribute as CFString)
            ?? copyElementAttribute(systemWide, kAXFocusedUIElementAttribute as CFString)

        if let element = focusedElement, !belongsToPid(element, pid: pid) {
            focusedElement = nil
        }

        if shouldAttemptManualAccessibility(
            bundleId: bundleId,
            focusedElement: focusedElement,
            focusedWindow: focusedWindow
        ) {
            if enableManualAccessibility(appElement) {
                manualAccessibilityEnabled = true
                let remaining = deadline.timeIntervalSinceNow
                if remaining > 0.05 {
                    Thread.sleep(forTimeInterval: min(0.03, remaining * 0.25))
                }
                focusedWindow = copyElementAttribute(appElement, kAXFocusedWindowAttribute as CFString)
                    ?? copyElementAttribute(appElement, kAXMainWindowAttribute as CFString)
                    ?? focusedWindow
                if let refreshedFocus = copyElementAttribute(appElement, kAXFocusedUIElementAttribute as CFString)
                    ?? copyElementAttribute(systemWide, kAXFocusedUIElementAttribute as CFString),
                    belongsToPid(refreshedFocus, pid: pid)
                {
                    focusedElement = refreshedFocus
                }
            }
        }

        let windowTitle = focusedWindow.map { cleanSnippet(copyStringAttribute($0, kAXTitleAttribute as CFString), maxChars: 180) } ?? ""
        var documentUrl = focusedWindow.map { extractUrl($0) } ?? ""

        var focusedRole = ""
        var focusedSubrole = ""
        var focusedLabel = ""
        var focusedPlaceholder = ""
        var selectedText = ""
        var textBeforeCursor = ""
        var textAfterCursor = ""
        var focusedFrame: CGRect? = nil

        if let focused = focusedElement {
            AXUIElementSetMessagingTimeout(focused, ipcTimeoutSeconds)
            focusedRole = copyStringAttribute(focused, kAXRoleAttribute as CFString) ?? ""
            focusedSubrole = copyStringAttribute(focused, kAXSubroleAttribute as CFString) ?? ""

            if isSecureElement(role: focusedRole, subrole: focusedSubrole) {
                return emptyPayload(
                    permissionGranted: true,
                    skippedReason: "secure_field",
                    appName: appName,
                    bundleId: bundleId,
                    pid: pid
                )
            }

            focusedLabel = extractElementLabel(focused)
            focusedPlaceholder = cleanSnippet(
                copyStringAttribute(focused, kAXPlaceholderValueAttribute as CFString),
                maxChars: 120
            )
            focusedFrame = copyFrame(focused)

            if documentUrl.isEmpty {
                documentUrl = findAncestorUrl(from: focused, maxHops: 8)
            }

            let focusedText = extractFocusedText(focused)
            selectedText = focusedText.selected
            textBeforeCursor = focusedText.before
            textAfterCursor = focusedText.after
        }

        let l2CharCount = selectedText.count + textBeforeCursor.count + textAfterCursor.count
        var seenTexts = Set<String>()
        for text in [windowTitle, focusedLabel, selectedText, textBeforeCursor, textAfterCursor] {
            let key = normalizeDedupKey(text)
            if !key.isEmpty {
                seenTexts.insert(key)
            }
        }

        var nearbyTexts: [String] = []
        let nearbyBudget = max(250, min(900, maxContextChars / 2))
        if let focused = focusedElement, canContinue() {
            nearbyTexts = collectNearbyTexts(
                focusedElement: focused,
                focusedFrame: focusedFrame,
                maxChars: nearbyBudget,
                seenTexts: &seenTexts
            )
        }

        var mainContentTexts: [String] = []
        let nearbyCharCount = nearbyTexts.reduce(0) { $0 + $1.count }
        let remainingBudget = maxContextChars - min(maxContextChars, l2CharCount + nearbyCharCount + windowTitle.count)
        if includeMainContent,
            remainingBudget >= 120,
            let window = focusedWindow,
            canContinue()
        {
            mainContentTexts = collectMainContentTexts(
                window: window,
                focusedElement: focusedElement,
                focusedFrame: focusedFrame,
                maxChars: min(remainingBudget, 1200),
                seenTexts: &seenTexts
            )
        }

        let maxDepthLevel: String
        if !mainContentTexts.isEmpty {
            maxDepthLevel = "L4"
        } else if !nearbyTexts.isEmpty {
            maxDepthLevel = "L3"
        } else if !selectedText.isEmpty || !textBeforeCursor.isEmpty || !textAfterCursor.isEmpty || !focusedLabel.isEmpty || !focusedPlaceholder.isEmpty {
            maxDepthLevel = "L2"
        } else if !appName.isEmpty || !windowTitle.isEmpty || !documentUrl.isEmpty {
            maxDepthLevel = "L1"
        } else {
            maxDepthLevel = "none"
        }

        return RawAxContextPayload(
            supported: true,
            permissionGranted: true,
            skippedReason: nil,
            appName: appName,
            bundleId: bundleId,
            pid: pid,
            windowTitle: windowTitle,
            documentUrl: documentUrl,
            focusedRole: focusedRole,
            focusedSubrole: focusedSubrole,
            focusedLabel: focusedLabel,
            focusedPlaceholder: focusedPlaceholder,
            selectedText: selectedText,
            textBeforeCursor: textBeforeCursor,
            textAfterCursor: textAfterCursor,
            nearbyTexts: nearbyTexts,
            mainContentTexts: mainContentTexts,
            maxDepthLevel: maxDepthLevel,
            elapsedMs: elapsedMs(),
            visitedNodes: visitedNodes,
            timedOut: timedOut,
            manualAccessibilityEnabled: manualAccessibilityEnabled
        )
    }

    private func emptyPayload(
        permissionGranted: Bool,
        skippedReason: String?,
        appName: String = "",
        bundleId: String = "",
        pid: Int32 = 0
    ) -> RawAxContextPayload {
        RawAxContextPayload(
            supported: true,
            permissionGranted: permissionGranted,
            skippedReason: skippedReason,
            appName: appName,
            bundleId: bundleId,
            pid: pid,
            windowTitle: "",
            documentUrl: "",
            focusedRole: "",
            focusedSubrole: "",
            focusedLabel: "",
            focusedPlaceholder: "",
            selectedText: "",
            textBeforeCursor: "",
            textAfterCursor: "",
            nearbyTexts: [],
            mainContentTexts: [],
            maxDepthLevel: "none",
            elapsedMs: elapsedMs(),
            visitedNodes: visitedNodes,
            timedOut: timedOut,
            manualAccessibilityEnabled: manualAccessibilityEnabled
        )
    }

    private func shouldAttemptManualAccessibility(
        bundleId: String,
        focusedElement: AXUIElement?,
        focusedWindow: AXUIElement?
    ) -> Bool {
        let lowerBundle = bundleId.lowercased()
        let isChromiumHint = chromiumLikeBundleHints.contains { lowerBundle.contains($0) }

        if focusedElement == nil {
            return isChromiumHint || focusedWindow != nil
        }
        guard let focused = focusedElement else {
            return isChromiumHint
        }
        let role = copyStringAttribute(focused, kAXRoleAttribute as CFString) ?? ""
        if role == "AXWindow" || role == "AXApplication" || role.isEmpty {
            return true
        }
        if isChromiumHint && role == "AXGroup" {
            let children = copyChildren(focused, limit: 2)
            return children.isEmpty
        }
        return false
    }

    private func enableManualAccessibility(_ appElement: AXUIElement) -> Bool {
        let manualErr = AXUIElementSetAttributeValue(
            appElement,
            "AXManualAccessibility" as CFString,
            kCFBooleanTrue
        )
        return manualErr == .success
    }

    private func extractFocusedText(_ element: AXUIElement) -> (selected: String, before: String, after: String) {
        let maxSelectedChars = min(400, maxContextChars / 3)
        let maxBeforeChars = min(600, maxContextChars / 2)
        let maxAfterChars = min(200, maxContextChars / 5)

        var selected = cleanTextBlock(
            copyStringAttribute(element, kAXSelectedTextAttribute as CFString),
            maxChars: maxSelectedChars,
            keepTail: false
        )
        var before = ""
        var after = ""

        if let selectedRange = copyRangeAttribute(element, kAXSelectedTextRangeAttribute as CFString),
            selectedRange.location >= 0
        {
            let totalChars = copyIntAttribute(element, kAXNumberOfCharactersAttribute as CFString)

            if selected.isEmpty && selectedRange.length > 0 {
                let clampedLen = min(selectedRange.length, maxSelectedChars * 2)
                if let rangeText = copyStringForRange(
                    element,
                    range: CFRange(location: selectedRange.location, length: clampedLen)
                ) {
                    selected = cleanTextBlock(rangeText, maxChars: maxSelectedChars, keepTail: false)
                }
            }

            let beforeStart = max(0, selectedRange.location - maxBeforeChars)
            let beforeLen = selectedRange.location - beforeStart
            if beforeLen > 0,
                let beforeRaw = copyStringForRange(
                    element,
                    range: CFRange(location: beforeStart, length: beforeLen)
                )
            {
                before = cleanTextBlock(beforeRaw, maxChars: maxBeforeChars, keepTail: true)
            }

            let afterStart = selectedRange.location + max(0, selectedRange.length)
            let desiredAfterLen: Int
            if let total = totalChars {
                desiredAfterLen = max(0, min(maxAfterChars, total - afterStart))
            } else {
                desiredAfterLen = maxAfterChars
            }
            if desiredAfterLen > 0,
                let afterRaw = copyStringForRange(
                    element,
                    range: CFRange(location: afterStart, length: desiredAfterLen)
                )
            {
                after = cleanTextBlock(afterRaw, maxChars: maxAfterChars, keepTail: false)
            }

            if before.isEmpty && after.isEmpty {
                let fallback = extractFromValueAttribute(
                    element,
                    caretRange: selectedRange,
                    totalChars: totalChars,
                    maxBeforeChars: maxBeforeChars,
                    maxAfterChars: maxAfterChars
                )
                before = fallback.before
                after = fallback.after
                if selected.isEmpty {
                    selected = fallback.selected
                }
            }
            return (selected, before, after)
        }

        // WebKit / Safari TextMarker fallback for selected text
        if selected.isEmpty,
            let markerRange = copyRawAttribute(element, "AXSelectedTextMarkerRange" as CFString),
            let markerText = copyParameterizedString(
                element,
                attribute: "AXStringForTextMarkerRange" as CFString,
                parameter: markerRange
            )
        {
            selected = cleanTextBlock(markerText, maxChars: maxSelectedChars, keepTail: false)
        }

        // Visible character range fallback (protects against huge terminal scrollback buffers)
        if let visibleRange = copyRangeAttribute(element, kAXVisibleCharacterRangeAttribute as CFString),
            visibleRange.length > 0
        {
            let sliceLen = min(visibleRange.length, maxBeforeChars)
            let sliceStart = visibleRange.location + max(0, visibleRange.length - sliceLen)
            if let visibleText = copyStringForRange(
                element,
                range: CFRange(location: sliceStart, length: sliceLen)
            ) {
                before = cleanTextBlock(visibleText, maxChars: maxBeforeChars, keepTail: true)
                return (selected, before, after)
            }
        }

        let totalChars = copyIntAttribute(element, kAXNumberOfCharactersAttribute as CFString)
        let fallback = extractFromValueAttribute(
            element,
            caretRange: nil,
            totalChars: totalChars,
            maxBeforeChars: maxBeforeChars,
            maxAfterChars: maxAfterChars
        )
        return (
            selected.isEmpty ? fallback.selected : selected,
            fallback.before,
            fallback.after
        )
    }

    private func extractFromValueAttribute(
        _ element: AXUIElement,
        caretRange: CFRange?,
        totalChars: Int?,
        maxBeforeChars: Int,
        maxAfterChars: Int
    ) -> (selected: String, before: String, after: String) {
        if let totalChars, totalChars > 200_000 {
            return ("", "", "")
        }
        guard let fullText = copyStringAttribute(element, kAXValueAttribute as CFString),
            !fullText.isEmpty
        else {
            return ("", "", "")
        }

        let nsText = fullText as NSString
        let utf16Length = nsText.length
        guard let caret = caretRange, caret.location >= 0, caret.location <= utf16Length else {
            return ("", cleanTextBlock(fullText, maxChars: maxBeforeChars, keepTail: true), "")
        }

        let clampedSelLen = max(0, min(caret.length, utf16Length - caret.location))
        let selected: String
        if clampedSelLen > 0 {
            let safeSelLen = min(clampedSelLen, 400)
            selected = cleanTextBlock(
                nsText.substring(with: NSRange(location: caret.location, length: safeSelLen)),
                maxChars: 400,
                keepTail: false
            )
        } else {
            selected = ""
        }

        let beforeStart = max(0, caret.location - maxBeforeChars)
        let beforeLen = caret.location - beforeStart
        let before = beforeLen > 0
            ? cleanTextBlock(
                nsText.substring(with: NSRange(location: beforeStart, length: beforeLen)),
                maxChars: maxBeforeChars,
                keepTail: true
            )
            : ""

        let afterStart = min(utf16Length, caret.location + clampedSelLen)
        let afterLen = min(maxAfterChars, utf16Length - afterStart)
        let after = afterLen > 0
            ? cleanTextBlock(
                nsText.substring(with: NSRange(location: afterStart, length: afterLen)),
                maxChars: maxAfterChars,
                keepTail: false
            )
            : ""

        return (selected, before, after)
    }

    private func collectNearbyTexts(
        focusedElement: AXUIElement,
        focusedFrame: CGRect?,
        maxChars: Int,
        seenTexts: inout Set<String>
    ) -> [String] {
        var candidates: [TextSnippetCandidate] = []
        var orderCounter = 0
        var current: AXUIElement = focusedElement
        var excludedChild: AXUIElement = focusedElement

        for hop in 0..<5 {
            guard canContinue() else { break }
            guard let parent = copyElementAttribute(current, kAXParentAttribute as CFString) else {
                break
            }
            AXUIElementSetMessagingTimeout(parent, ipcTimeoutSeconds)
            let parentRole = copyStringAttribute(parent, kAXRoleAttribute as CFString) ?? ""
            if parentRole == "AXApplication" {
                break
            }

            let children = copyPreferredChildren(parent, limit: 36, preferTail: true)
            for child in children {
                guard canContinue() else { break }
                if CFEqual(child, excludedChild) || CFEqual(child, focusedElement) {
                    continue
                }
                collectTextCandidates(
                    from: child,
                    depth: 0,
                    maxSubDepth: hop <= 1 ? 4 : 3,
                    focusedElement: focusedElement,
                    focusedFrame: focusedFrame,
                    orderCounter: &orderCounter,
                    candidates: &candidates
                )
                if candidates.count >= 48 {
                    break
                }
            }

            if totalCandidateChars(candidates) >= maxChars && candidates.count >= 4 {
                break
            }
            if parentRole == "AXWindow" {
                break
            }
            excludedChild = parent
            current = parent
        }

        return selectRankedSnippets(
            candidates: candidates,
            maxChars: maxChars,
            seenTexts: &seenTexts
        )
    }

    private func collectMainContentTexts(
        window: AXUIElement,
        focusedElement: AXUIElement?,
        focusedFrame: CGRect?,
        maxChars: Int,
        seenTexts: inout Set<String>
    ) -> [String] {
        var candidates: [TextSnippetCandidate] = []
        var orderCounter = 0

        let contentRoots = findMainContentRoots(in: window, focusedFrame: focusedFrame)
        let targets = contentRoots.isEmpty ? [window] : contentRoots

        for root in targets {
            guard canContinue() else { break }
            collectTextCandidates(
                from: root,
                depth: 0,
                maxSubDepth: maxDepth,
                focusedElement: focusedElement,
                focusedFrame: focusedFrame,
                orderCounter: &orderCounter,
                candidates: &candidates
            )
            if totalCandidateChars(candidates) >= maxChars * 2 {
                break
            }
        }

        return selectRankedSnippets(
            candidates: candidates,
            maxChars: maxChars,
            seenTexts: &seenTexts
        )
    }

    private func findMainContentRoots(
        in window: AXUIElement,
        focusedFrame: CGRect?
    ) -> [AXUIElement] {
        let windowFrame = copyFrame(window)
        var scored: [(element: AXUIElement, score: CGFloat)] = []
        var queue: [(element: AXUIElement, depth: Int)] = [(window, 0)]
        var index = 0

        while index < queue.count && scored.count < 12 && canContinue() {
            let (node, depth) = queue[index]
            index += 1
            visitedNodes += 1

            let role = copyStringAttribute(node, kAXRoleAttribute as CFString) ?? ""
            if ignoredContainerRoles.contains(role) {
                continue
            }

            if depth > 0,
                ["AXWebArea", "AXScrollArea", "AXTextArea", "AXList", "AXOutline", "AXTable"].contains(role)
            {
                let frame = copyFrame(node)
                let area = frame.map { max(0, $0.width) * max(0, $0.height) } ?? 0
                let windowArea = windowFrame.map { max(1, $0.width * $0.height) } ?? 1
                let areaRatio = area / windowArea
                if areaRatio >= 0.08 || role == "AXWebArea" {
                    var score = areaRatio * 100.0
                    if role == "AXWebArea" { score += 40.0 }
                    if let f = frame, let focusF = focusedFrame {
                        let dist = spatialDistanceScore(candidateFrame: f, focusedFrame: focusF)
                        score += max(0, 60.0 - dist / 15.0)
                    }
                    scored.append((node, score))
                    continue
                }
            }

            if depth < 4 {
                let children = copyPreferredChildren(node, limit: 24, preferTail: false)
                for child in children {
                    queue.append((child, depth + 1))
                }
            }
        }

        return scored
            .sorted { $0.score > $1.score }
            .prefix(2)
            .map(\.element)
    }

    private func collectTextCandidates(
        from element: AXUIElement,
        depth: Int,
        maxSubDepth: Int,
        focusedElement: AXUIElement?,
        focusedFrame: CGRect?,
        orderCounter: inout Int,
        candidates: inout [TextSnippetCandidate]
    ) {
        guard depth <= maxSubDepth, canContinue() else {
            return
        }
        if let focusedElement, CFEqual(element, focusedElement) {
            return
        }

        visitedNodes += 1
        AXUIElementSetMessagingTimeout(element, ipcTimeoutSeconds)

        let role = copyStringAttribute(element, kAXRoleAttribute as CFString) ?? ""
        let subrole = copyStringAttribute(element, kAXSubroleAttribute as CFString) ?? ""
        if ignoredContainerRoles.contains(role) || isSecureElement(role: role, subrole: subrole) {
            return
        }

        if textBearingRoles.contains(role) {
            if let text = extractNodeText(element, role: role), !text.isEmpty {
                let frame = copyFrame(element)
                let distance = computeCandidateDistance(frame: frame, focusedFrame: focusedFrame)
                candidates.append(
                    TextSnippetCandidate(
                        text: text,
                        frame: frame,
                        distance: distance,
                        order: orderCounter
                    )
                )
                orderCounter += 1
                // Text leaf nodes rarely need child traversal unless AXLink/AXCell/AXHeading
                if !["AXLink", "AXCell", "AXHeading", "AXParagraph"].contains(role) {
                    return
                }
            }
        }

        if depth == maxSubDepth {
            return
        }

        let preferTail = ["AXList", "AXScrollArea", "AXTable", "AXOutline"].contains(role)
        let children = copyPreferredChildren(element, limit: 28, preferTail: preferTail)
        for child in children {
            guard canContinue() else { break }
            collectTextCandidates(
                from: child,
                depth: depth + 1,
                maxSubDepth: maxSubDepth,
                focusedElement: focusedElement,
                focusedFrame: focusedFrame,
                orderCounter: &orderCounter,
                candidates: &candidates
            )
        }
    }

    private func extractNodeText(_ element: AXUIElement, role: String) -> String? {
        if role == "AXTextArea" || role == "AXTextField" {
            if let total = copyIntAttribute(element, kAXNumberOfCharactersAttribute as CFString),
                total > 80_000
            {
                if let visibleRange = copyRangeAttribute(element, kAXVisibleCharacterRangeAttribute as CFString),
                    visibleRange.length > 0
                {
                    let len = min(visibleRange.length, 320)
                    let start = visibleRange.location + max(0, visibleRange.length - len)
                    if let slice = copyStringForRange(element, range: CFRange(location: start, length: len)) {
                        return cleanSnippet(slice, maxChars: 320)
                    }
                }
                return nil
            }
        }

        if let value = copyStringAttribute(element, kAXValueAttribute as CFString) {
            let cleaned = cleanSnippet(value, maxChars: 320)
            if !cleaned.isEmpty {
                return cleaned
            }
        }
        if let title = copyStringAttribute(element, kAXTitleAttribute as CFString) {
            let cleaned = cleanSnippet(title, maxChars: 200)
            if !cleaned.isEmpty {
                return cleaned
            }
        }
        if role == "AXStaticText" || role == "AXHeading" || role == "AXLink" {
            if let desc = copyStringAttribute(element, kAXDescriptionAttribute as CFString) {
                let cleaned = cleanSnippet(desc, maxChars: 200)
                if !cleaned.isEmpty {
                    return cleaned
                }
            }
        }
        return nil
    }

    private func selectRankedSnippets(
        candidates: [TextSnippetCandidate],
        maxChars: Int,
        seenTexts: inout Set<String>
    ) -> [String] {
        guard !candidates.isEmpty, maxChars > 0 else {
            return []
        }

        let sortedByProximity = candidates.sorted { lhs, rhs in
            if abs(lhs.distance - rhs.distance) > 1.0 {
                return lhs.distance < rhs.distance
            }
            return lhs.order < rhs.order
        }

        var chosen: [TextSnippetCandidate] = []
        var usedChars = 0

        for candidate in sortedByProximity {
            let key = normalizeDedupKey(candidate.text)
            if key.isEmpty || seenTexts.contains(key) {
                continue
            }
            let remaining = maxChars - usedChars
            if remaining < 16 {
                break
            }
            let text = candidate.text.count > remaining
                ? String(candidate.text.prefix(remaining))
                : candidate.text
            seenTexts.insert(key)
            chosen.append(
                TextSnippetCandidate(
                    text: text,
                    frame: candidate.frame,
                    distance: candidate.distance,
                    order: candidate.order
                )
            )
            usedChars += text.count + 1
        }

        // Restore natural reading order (top-to-bottom, left-to-right, then traversal order)
        let ordered = chosen.sorted { lhs, rhs in
            if let lf = lhs.frame, let rf = rhs.frame {
                if abs(lf.minY - rf.minY) > 12.0 {
                    return lf.minY < rf.minY
                }
                if abs(lf.minX - rf.minX) > 12.0 {
                    return lf.minX < rf.minX
                }
            }
            return lhs.order < rhs.order
        }

        return ordered.map(\.text)
    }

    private func computeCandidateDistance(frame: CGRect?, focusedFrame: CGRect?) -> CGFloat {
        guard let frame, let focusedFrame else {
            return 500.0
        }
        return spatialDistanceScore(candidateFrame: frame, focusedFrame: focusedFrame)
    }

    /// Lower score = closer / higher priority.
    /// Strongly favors text directly above or immediately to the left of the input field.
    private func spatialDistanceScore(candidateFrame: CGRect, focusedFrame: CGRect) -> CGFloat {
        let dx: CGFloat
        if candidateFrame.maxX < focusedFrame.minX {
            dx = focusedFrame.minX - candidateFrame.maxX
        } else if candidateFrame.minX > focusedFrame.maxX {
            dx = candidateFrame.minX - focusedFrame.maxX
        } else {
            dx = 0.0
        }

        let dy: CGFloat
        if candidateFrame.maxY < focusedFrame.minY {
            dy = focusedFrame.minY - candidateFrame.maxY
        } else if candidateFrame.minY > focusedFrame.maxY {
            dy = candidateFrame.minY - focusedFrame.maxY
        } else {
            dy = 0.0
        }

        var score = hypot(dx, dy)
        // macOS AX coordinates have origin at top-left: smaller Y is above.
        let isAbove = candidateFrame.maxY <= focusedFrame.minY + 12.0
        let horizontalOverlap = min(candidateFrame.maxX, focusedFrame.maxX) - max(candidateFrame.minX, focusedFrame.minX)
        if isAbove && horizontalOverlap > 0 {
            score *= 0.65
        } else if candidateFrame.minY > focusedFrame.maxY + 20.0 {
            score *= 1.35
        }
        return score
    }

    private func totalCandidateChars(_ candidates: [TextSnippetCandidate]) -> Int {
        candidates.reduce(0) { $0 + $1.text.count }
    }

    private func extractElementLabel(_ element: AXUIElement) -> String {
        if let title = copyStringAttribute(element, kAXTitleAttribute as CFString) {
            let cleaned = cleanSnippet(title, maxChars: 120)
            if !cleaned.isEmpty {
                return cleaned
            }
        }
        if let desc = copyStringAttribute(element, kAXDescriptionAttribute as CFString) {
            let cleaned = cleanSnippet(desc, maxChars: 120)
            if !cleaned.isEmpty {
                return cleaned
            }
        }
        if let titleElem = copyElementAttribute(element, kAXTitleUIElementAttribute as CFString) {
            if let value = copyStringAttribute(titleElem, kAXValueAttribute as CFString) {
                return cleanSnippet(value, maxChars: 120)
            }
            if let title = copyStringAttribute(titleElem, kAXTitleAttribute as CFString) {
                return cleanSnippet(title, maxChars: 120)
            }
        }
        return ""
    }

    private func findAncestorUrl(from element: AXUIElement, maxHops: Int) -> String {
        var current = element
        for _ in 0..<maxHops {
            let url = extractUrl(current)
            if !url.isEmpty {
                return url
            }
            guard let parent = copyElementAttribute(current, kAXParentAttribute as CFString) else {
                break
            }
            current = parent
        }
        return ""
    }

    private func extractUrl(_ element: AXUIElement) -> String {
        for attr in [kAXURLAttribute as CFString, kAXDocumentAttribute as CFString] {
            if let raw = copyRawAttribute(element, attr) {
                if let url = raw as? URL {
                    return cleanSnippet(url.absoluteString, maxChars: 240)
                }
                if let str = raw as? String {
                    let cleaned = cleanSnippet(str, maxChars: 240)
                    if !cleaned.isEmpty {
                        return cleaned
                    }
                }
            }
        }
        return ""
    }

    private func isSecureElement(role: String, subrole: String) -> Bool {
        role == "AXSecureTextField" || subrole == "AXSecureTextField"
    }

    private func belongsToPid(_ element: AXUIElement, pid: Int32) -> Bool {
        var elementPid: pid_t = 0
        guard AXUIElementGetPid(element, &elementPid) == .success else {
            return false
        }
        return elementPid == pid
    }

    private func copyPreferredChildren(
        _ element: AXUIElement,
        limit: Int,
        preferTail: Bool
    ) -> [AXUIElement] {
        for attr in [
            kAXVisibleChildrenAttribute as CFString,
            kAXVisibleRowsAttribute as CFString,
            kAXChildrenAttribute as CFString,
        ] {
            if let raw = copyRawAttribute(element, attr),
                let array = raw as? [AXUIElement],
                !array.isEmpty
            {
                if array.count <= limit {
                    return array
                }
                if preferTail {
                    return Array(array.suffix(limit))
                }
                return Array(array.prefix(limit))
            }
        }
        return []
    }

    private func copyChildren(_ element: AXUIElement, limit: Int) -> [AXUIElement] {
        copyPreferredChildren(element, limit: limit, preferTail: false)
    }

    private func copyRawAttribute(_ element: AXUIElement, _ attribute: CFString) -> CFTypeRef? {
        var value: CFTypeRef?
        let err = AXUIElementCopyAttributeValue(element, attribute, &value)
        guard err == .success else {
            return nil
        }
        return value
    }

    private func copyElementAttribute(_ element: AXUIElement, _ attribute: CFString) -> AXUIElement? {
        guard let raw = copyRawAttribute(element, attribute),
            CFGetTypeID(raw) == AXUIElementGetTypeID()
        else {
            return nil
        }
        return (raw as! AXUIElement)
    }

    private func copyStringAttribute(_ element: AXUIElement, _ attribute: CFString) -> String? {
        guard let raw = copyRawAttribute(element, attribute) else {
            return nil
        }
        if let str = raw as? String {
            return str
        }
        if let attributed = raw as? NSAttributedString {
            return attributed.string
        }
        return nil
    }

    private func copyIntAttribute(_ element: AXUIElement, _ attribute: CFString) -> Int? {
        guard let raw = copyRawAttribute(element, attribute) else {
            return nil
        }
        if let number = raw as? NSNumber {
            return number.intValue
        }
        return nil
    }

    private func copyRangeAttribute(_ element: AXUIElement, _ attribute: CFString) -> CFRange? {
        guard let raw = copyRawAttribute(element, attribute),
            CFGetTypeID(raw) == AXValueGetTypeID()
        else {
            return nil
        }
        let axValue = raw as! AXValue
        guard AXValueGetType(axValue) == .cfRange else {
            return nil
        }
        var range = CFRange(location: 0, length: 0)
        guard AXValueGetValue(axValue, .cfRange, &range) else {
            return nil
        }
        return range
    }

    private func copyStringForRange(_ element: AXUIElement, range: CFRange) -> String? {
        var mutableRange = range
        guard let axRange = AXValueCreate(.cfRange, &mutableRange) else {
            return nil
        }
        return copyParameterizedString(
            element,
            attribute: kAXStringForRangeParameterizedAttribute as CFString,
            parameter: axRange
        )
    }

    private func copyParameterizedString(
        _ element: AXUIElement,
        attribute: CFString,
        parameter: CFTypeRef
    ) -> String? {
        var result: CFTypeRef?
        let err = AXUIElementCopyParameterizedAttributeValue(element, attribute, parameter, &result)
        guard err == .success, let raw = result else {
            return nil
        }
        if let str = raw as? String {
            return str
        }
        if let attributed = raw as? NSAttributedString {
            return attributed.string
        }
        return nil
    }

    private func copyFrame(_ element: AXUIElement) -> CGRect? {
        guard let posRaw = copyRawAttribute(element, kAXPositionAttribute as CFString),
            let sizeRaw = copyRawAttribute(element, kAXSizeAttribute as CFString),
            CFGetTypeID(posRaw) == AXValueGetTypeID(),
            CFGetTypeID(sizeRaw) == AXValueGetTypeID()
        else {
            return nil
        }
        var point = CGPoint.zero
        var size = CGSize.zero
        let posValue = posRaw as! AXValue
        let sizeValue = sizeRaw as! AXValue
        guard AXValueGetType(posValue) == .cgPoint,
            AXValueGetType(sizeValue) == .cgSize,
            AXValueGetValue(posValue, .cgPoint, &point),
            AXValueGetValue(sizeValue, .cgSize, &size)
        else {
            return nil
        }
        return CGRect(origin: point, size: size)
    }
}

private func cleanSnippet(_ raw: String?, maxChars: Int) -> String {
    guard let raw else { return "" }
    let collapsed = raw
        .replacingOccurrences(of: "\r\n", with: "\n")
        .replacingOccurrences(of: "\r", with: "\n")
        .components(separatedBy: .newlines)
        .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
        .filter { !$0.isEmpty }
        .joined(separator: " ")
    if collapsed.count <= maxChars {
        return collapsed
    }
    return String(collapsed.prefix(maxChars))
}

private func cleanTextBlock(_ raw: String?, maxChars: Int, keepTail: Bool) -> String {
    guard let raw else { return "" }
    let normalized = raw
        .replacingOccurrences(of: "\r\n", with: "\n")
        .replacingOccurrences(of: "\r", with: "\n")
        .trimmingCharacters(in: .newlines)
    if normalized.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
        return ""
    }
    if normalized.count <= maxChars {
        return normalized
    }
    if keepTail {
        return String(normalized.suffix(maxChars))
    }
    return String(normalized.prefix(maxChars))
}

private func normalizeDedupKey(_ text: String) -> String {
    text.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
}

@_cdecl("macos_capture_ax_context_json")
public func macos_capture_ax_context_json(
    _ includeMainContent: Int32,
    _ maxContextChars: Int32,
    _ timeoutMs: Int32
) -> UnsafeMutablePointer<CChar>? {
    let session = AxCaptureSession(
        includeMainContent: includeMainContent != 0,
        maxContextChars: Int(maxContextChars),
        timeoutMs: Int(timeoutMs)
    )
    let payload = session.capture()
    let encoder = JSONEncoder()
    guard let data = try? encoder.encode(payload),
        let json = String(data: data, encoding: .utf8)
    else {
        return nil
    }
    return strdup(json)
}

@_cdecl("macos_free_c_string")
public func macos_free_c_string(_ pointer: UnsafeMutablePointer<CChar>?) {
    guard let pointer else {
        return
    }
    free(pointer)
}
