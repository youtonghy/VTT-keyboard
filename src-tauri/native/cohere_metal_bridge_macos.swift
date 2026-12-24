import Foundation
import Metal

@_silgen_name("cohere_metal_embedded_shader")
private func cohere_metal_embedded_shader(_ name: UnsafePointer<CChar>) -> UnsafePointer<CChar>?

enum CohereMetalEmbeddedShaders {
    static func source(named name: String) -> String? {
        name.withCString { cName in
            guard let ptr = cohere_metal_embedded_shader(cName) else {
                return nil
            }
            return String(cString: ptr)
        }
    }
}

private final class CohereMetalRuntimeHolder {
    static let shared = CohereMetalRuntimeHolder()

    private let lock = NSLock()
    private var engine: Engine?
    private var loadedDir: String?

    func isAvailable() -> Bool {
        guard #available(macOS 26, *) else { return false }
        return MTLCreateSystemDefaultDevice() != nil
    }

    func load(modelDir: String) throws {
        lock.lock()
        defer { lock.unlock() }
        try ensureLoadedLocked(modelDir: modelDir)
    }

    func unload() {
        lock.lock()
        defer { lock.unlock() }
        engine = nil
        loadedDir = nil
    }

    func keepWarm() -> Bool {
        lock.lock()
        defer { lock.unlock() }
        guard let engine else { return false }
        do {
            try engine.keepWarm()
            return true
        } catch {
            return false
        }
    }

    func transcribe(
        modelDir: String,
        samples: [Float],
        language: String,
        mode: Engine.Mode
    ) throws -> String {
        lock.lock()
        defer { lock.unlock() }
        let eng = try ensureLoadedLocked(modelDir: modelDir)
        let (text, _) = try eng.transcribe(samples, mode: mode, language: language)
        return text
    }

    @discardableResult
    private func ensureLoadedLocked(modelDir: String) throws -> Engine {
        if let existing = engine, loadedDir == modelDir {
            return existing
        }
        // Release previous GPU buffers before allocating a new model to avoid peak memory spikes.
        engine = nil
        loadedDir = nil
        let folder = URL(fileURLWithPath: modelDir, isDirectory: true)
        let created = try Engine(folder: folder)
        engine = created
        loadedDir = modelDir
        return created
    }
}

private func writeError(_ error: Error, to errOut: UnsafeMutablePointer<UnsafeMutablePointer<CChar>?>?) {
    guard let errOut else { return }
    let message: String
    if let localized = error as? LocalizedError, let desc = localized.errorDescription, !desc.isEmpty {
        message = desc
    } else {
        message = String(describing: error)
    }
    errOut.pointee = strdup(message)
}

@_cdecl("cohere_metal_is_available")
public func cohere_metal_is_available() -> Int32 {
    CohereMetalRuntimeHolder.shared.isAvailable() ? 1 : 0
}

@_cdecl("cohere_metal_load")
public func cohere_metal_load(
    _ modelDirPtr: UnsafePointer<CChar>?,
    _ errOut: UnsafeMutablePointer<UnsafeMutablePointer<CChar>?>?
) -> Int32 {
    guard let modelDirPtr else {
        errOut?.pointee = strdup("model directory path is null")
        return 0
    }
    let modelDir = String(cString: modelDirPtr)
    do {
        try CohereMetalRuntimeHolder.shared.load(modelDir: modelDir)
        return 1
    } catch {
        writeError(error, to: errOut)
        return 0
    }
}

@_cdecl("cohere_metal_unload")
public func cohere_metal_unload() {
    CohereMetalRuntimeHolder.shared.unload()
}

@_cdecl("cohere_metal_keep_warm")
public func cohere_metal_keep_warm() -> Int32 {
    CohereMetalRuntimeHolder.shared.keepWarm() ? 1 : 0
}

@_cdecl("cohere_metal_transcribe")
public func cohere_metal_transcribe(
    _ modelDirPtr: UnsafePointer<CChar>?,
    _ samplesPtr: UnsafePointer<Float>?,
    _ sampleCount: Int32,
    _ languagePtr: UnsafePointer<CChar>?,
    _ modePtr: UnsafePointer<CChar>?,
    _ textOut: UnsafeMutablePointer<UnsafeMutablePointer<CChar>?>?,
    _ errOut: UnsafeMutablePointer<UnsafeMutablePointer<CChar>?>?
) -> Int32 {
    guard let modelDirPtr else {
        errOut?.pointee = strdup("model directory path is null")
        return 0
    }
    guard sampleCount >= 0 else {
        errOut?.pointee = strdup("invalid sample count")
        return 0
    }
    let modelDir = String(cString: modelDirPtr)
    let samples: [Float]
    if sampleCount == 0 || samplesPtr == nil {
        samples = []
    } else {
        let buffer = UnsafeBufferPointer(start: samplesPtr, count: Int(sampleCount))
        samples = Array(buffer)
    }

    let rawLang = languagePtr.map { String(cString: $0).trimmingCharacters(in: .whitespacesAndNewlines) } ?? ""
    let language = rawLang.isEmpty ? "auto" : rawLang

    let rawMode = modePtr.map { String(cString: $0).trimmingCharacters(in: .whitespacesAndNewlines).lowercased() } ?? ""
    let mode: Engine.Mode = rawMode == "verbatim" ? .verbatim : .clean

    do {
        let text = try CohereMetalRuntimeHolder.shared.transcribe(
            modelDir: modelDir,
            samples: samples,
            language: language,
            mode: mode
        )
        textOut?.pointee = strdup(text)
        return 1
    } catch {
        writeError(error, to: errOut)
        return 0
    }
}

@_cdecl("cohere_metal_free_c_string")
public func cohere_metal_free_c_string(_ pointer: UnsafeMutablePointer<CChar>?) {
    if let pointer {
        free(pointer)
    }
}
