import SwiftUI
import HealthKit
import UniformTypeIdentifiers

// Diagnostic en lecture seule de la synchronisation Mi Fitness -> Apple Santé.
// Pas de connexion BLE, aucun accès au firmware, et AUCUNE alarme réelle.
struct SleepRow: Codable, Identifiable {
    let id: String
    let startMs: Int64
    let endMs: Int64
    let stage: String
    let source: String
    let recordedAtMs: Int64?
}

struct AuditExport: Codable {
    let format: String
    let exportedAtMs: Int64
    let samples: [SleepRow]
    let warning: String
}

final class SleepAuditStore: ObservableObject {
    @Published var rows: [SleepRow] = []
    @Published var availableSources: [String] = []
    @Published var selectedSource: String = "Toutes"
    @Published var message = "Autorise la lecture pour contrôler les données réellement synchronisées."
    @Published var isLoading = false
    private let healthStore = HKHealthStore()

    private func stageName(_ value: Int) -> String? {
        guard let v = HKCategoryValueSleepAnalysis(rawValue: value) else { return nil }
        switch v {
        case .awake: return "awake"
        case .asleepCore: return "asleepCore"
        case .asleepDeep: return "asleepDeep"
        case .asleepREM: return "asleepREM"
        case .asleepUnspecified: return "asleepUnspecified"
        case .inBed: return "inBed"
        default: return "asleepUnspecified"
        }
    }
    func start() {
        guard HKHealthStore.isHealthDataAvailable() else {
            message = "Apple Santé est indisponible sur cet appareil."
            return
        }
        guard let type = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) else {
            message = "Le type sommeil est indisponible."
            return
        }
        isLoading = true
        healthStore.requestAuthorization(toShare: [], read: [type]) { [weak self] _, error in
            DispatchQueue.main.async {
                if let error = error {
                    self?.isLoading = false
                    self?.message = "Autorisation échouée : \(error.localizedDescription)"
                } else { self?.refresh() }
            }
        }
    }
    func refresh() {
        guard let type = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) else { return }
        isLoading = true
        let since = Date().addingTimeInterval(-72*3600)
        let predicate = HKQuery.predicateForSamples(withStart: since, end: Date(), options: [])
        let order = NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)
        let query = HKSampleQuery(sampleType: type, predicate: predicate,
                                  limit: 2000, sortDescriptors: [order]) { [weak self] _, samples, error in
            let mapped: [SleepRow] = (samples as? [HKCategorySample] ?? []).compactMap { item in
                guard let stage = self?.stageName(item.value) else { return nil }
                // HKSample has no reliable "time inserted in HealthKit" field.
                // The recordedAtMs field is therefore ALWAYS null.
                return SleepRow(id: item.uuid.uuidString,
                    startMs: Int64(item.startDate.timeIntervalSince1970 * 1000),
                    endMs: Int64(item.endDate.timeIntervalSince1970 * 1000),
                    stage: stage,
                    source: item.sourceRevision.source.name,
                    recordedAtMs: nil)
            }
            DispatchQueue.main.async {
                self?.isLoading = false
                if let error = error { self?.message = "Lecture impossible : \(error.localizedDescription)"; return }
                self?.rows = mapped
                self?.availableSources = Array(Set(mapped.map(\.source))).sorted()
                self?.message = mapped.isEmpty ? "Aucun échantillon visible depuis 72 h. Vérifie les autorisations dans Santé." : "\(mapped.count) échantillon(s) lus localement dans Apple Santé."
            }
        }
        healthStore.execute(query)
    }
    var filtered: [SleepRow] { rows.filter { selectedSource == "Toutes" || $0.source == selectedSource } }
    var latestEnd: Date? { filtered.map(\.endMs).max().map { Date(timeIntervalSince1970: Double($0)/1000) } }
    var exportJSON: Data? {
        // Le fichier sort uniquement si l'utilisateur choisit explicitement Exporter.
        let obj = AuditExport(format: "somniband-healthkit-audit-v1",
                              exportedAtMs: Int64(Date().timeIntervalSince1970 * 1000),
                              samples: filtered,
                              warning: "Historique Apple Santé : ne prouve PAS une détection native temps réel sur la montre.")
        return try? JSONEncoder().encode(obj)
    }
}

struct JSONAuditFile: FileDocument {
    static var readableContentTypes: [UTType] { [.json] }
    var data: Data
    init(data: Data) { self.data = data }
    init(configuration: ReadConfiguration) throws { data = configuration.file.regularFileContents ?? Data() }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper { FileWrapper(regularFileWithContents: data) }
}

@main struct SomniBandAuditApp: App {
    var body: some Scene { WindowGroup { AuditView() } }
}

struct AuditView: View {
    @StateObject private var store = SleepAuditStore()
    @State private var showExporter = false
    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text("Sommeil Xiaomi · diagnostic")
                        .font(.title.bold()).foregroundStyle(.mint)
                    Text("Lecture de l'historique Apple Santé, sans modifier l'appairage Xiaomi. Ce n'est pas un réveil et ne sait pas lire l'état actuel du bracelet.")
                        .font(.subheadline).foregroundStyle(.secondary)
                    GroupBox("Dernière donnée") {
                        VStack(alignment: .leading, spacing: 8) {
                            if let date = store.latestEnd {
                                Text(date, style: .date).font(.headline)
                                Text(date, style: .time)
                                Text("Fin de l'échantillon, pas heure de synchronisation").font(.caption).foregroundStyle(.secondary)
                            } else { Text("Aucune donnée").foregroundStyle(.secondary) }
                        }.frame(maxWidth: .infinity, alignment: .leading)
                    }
                    Text(store.message).font(.subheadline)
                    Button("Autoriser puis lire Apple Santé") { store.start() }
                        .buttonStyle(.borderedProminent).disabled(store.isLoading)
                    Button("Actualiser") { store.refresh() }.disabled(store.isLoading)
                    Picker("Source", selection: $store.selectedSource) {
                        Text("Toutes").tag("Toutes")
                        ForEach(store.availableSources, id: \.self) { Text($0).tag($0) }
                    }
                    Button("Exporter un JSON pour SomniBand Studio") { showExporter = true }
                        .disabled(store.filtered.isEmpty)
                        .buttonStyle(.bordered)
                    ForEach(store.filtered.prefix(80)) { sample in
                        VStack(alignment: .leading, spacing: 3) {
                            Text("\(sample.stage) · \(sample.source)").font(.subheadline.bold())
                            Text("\(Date(timeIntervalSince1970: Double(sample.startMs)/1000).formatted(date: .abbreviated, time: .shortened)) → \(Date(timeIntervalSince1970: Double(sample.endMs)/1000).formatted(date: .omitted, time: .shortened))")
                                .font(.caption).foregroundStyle(.secondary)
                        }.padding(.vertical, 3)
                    }
                }.padding()
            }
            .navigationTitle("SomniBand Audit")
            .toolbarColorScheme(.dark, for: .navigationBar)
            .preferredColorScheme(.dark)
            .fileExporter(isPresented: $showExporter,
                          document: JSONAuditFile(data: store.exportJSON ?? Data()),
                          contentType: .json,
                          defaultFilename: "somniband-sommeil-audit") { _ in }
        }
    }
}
