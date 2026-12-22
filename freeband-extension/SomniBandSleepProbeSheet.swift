import Foundation
import SwiftUI
import Combine
import UniformTypeIdentifiers

// Permet un VRAI fichier JSON compatible avec analyser_sommeil_live.py.
struct SomniBandJSONDocument: FileDocument {
    static var readableContentTypes: [UTType] { [.json] }
    var data: Data

    init(data: Data) { self.data = data }

    init(configuration: ReadConfiguration) throws {
        self.data = configuration.file.regularFileContents ?? Data()
    }

    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: data)
    }
}

// Compagnon iPhone EXPÉRIMENTAL : états natifs via Bluetooth, pas API Vela embarquée.
// Important : iOS peut suspendre l'app verrouillée. Ce n'est pas un réveil principal fiable.
struct SomniBandSleepProbeSheet: View {
    let band: Band
    @EnvironmentObject private var model: AppModel
    @EnvironmentObject private var link: BandLink

    @AppStorage("somniband.goal.minutes") private var goalMinutes = 480
    @AppStorage("somniband.pattern") private var pattern = 1
    @AppStorage("somniband.repetitions") private var repetitions = 3
    @AppStorage("somniband.interval.minutes") private var intervalMinutes = 2
    @State private var clock = Date()
    @State private var isExporting = false
    @State private var exportDocument = SomniBandJSONDocument(data: Data("[]".utf8))
    @State private var exportError: String?

    private let ticker = Timer.publish(every: 1, on: .main, in: .common).autoconnect()
    private var active: Bool { link.bandID == band.id && link.phase.isBusy }
    private var readings: [BandLink.SleepReading] { link.bandID == band.id ? link.sleepReadings : [] }
    private var last: BandLink.SleepReading? { readings.last }

    private func label(_ v: Bool?) -> String {
        guard let v else { return "Inconnu" }
        return v ? "Endormi" : "Éveillé"
    }

    private func exportJournal() {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        encoder.dateEncodingStrategy = .iso8601
        do {
            exportDocument = SomniBandJSONDocument(data: try encoder.encode(readings))
            exportError = nil
            isExporting = true
        } catch {
            exportError = "Erreur d’export : \(error.localizedDescription)"
        }
    }

    private var elapsedLabel: String {
        let s = max(0, Int(link.sleepCounter.sleepSeconds))
        return String(format: "%02d:%02d:%02d", s / 3600, (s / 60) % 60, s % 60)
    }

    private var canStart: Bool { !link.phase.isBusy }

    private func start() {
        link.configureSomniBand(goalMinutes: goalMinutes, pattern: pattern,
                                repetitions: repetitions, intervalMinutes: intervalMinutes)
        model.start(band, .sleepProbe)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 15) {
                    Text("Lecture des états natifs Xiaomi 2/78 et 2/79. Une mesure d'état toutes les 30 secondes tant que la connexion reste active.")
                        .font(.subheadline)
                    GroupBox("Temps de sommeil confirmé") {
                        VStack(alignment: .leading, spacing: 8) {
                            Text(elapsedLabel).font(.system(size: 36, weight: .semibold, design: .rounded)).monospacedDigit()
                            ProgressView(value: min(link.sleepCounter.sleepSeconds / Double(max(1, goalMinutes) * 60), 1))
                            Text("Objectif : \(goalMinutes / 60) h \(goalMinutes % 60) min")
                            Text("État Xiaomi : \(label(last?.asleep))")
                            Text("Bracelet porté : \(last?.worn == true ? "oui" : last?.worn == false ? "non" : "inconnu")")
                            Text("Signal : \(link.sleepCounter.isFresh(at: clock) ? "récent" : "absent / ancien")")
                            Text("Lacunes ignorées : \(link.sleepCounter.gapCount)")
                            if let last {
                                Text("Dernier message : \(last.receivedAt.formatted(date: .abbreviated, time: .standard)) · \(last.origin)")
                                    .font(.caption)
                            }
                            if link.sleepAlarmTriggered {
                                Text("Seuil atteint — \(link.sleepAlarmCyclesSent) cycle(s) envoyés")
                                    .foregroundStyle(.orange)
                            }
                        }.frame(maxWidth: .infinity, alignment: .leading)
                    }
                    GroupBox("Réglages du réveil") {
                        VStack(alignment: .leading, spacing: 12) {
                            Stepper("Sommeil net : \(goalMinutes / 60) h \(goalMinutes % 60) min", value: $goalMinutes, in: 60...720, step: 15)
                            Picker("Vibrations", selection: $pattern) {
                                Text("Douces").tag(0)
                                Text("Doubles").tag(1)
                                Text("Longues").tag(2)
                                Text("Intenses").tag(3)
                            }
                            Stepper("Cycles : \(repetitions)", value: $repetitions, in: 1...10)
                            Picker("Rappel", selection: $intervalMinutes) {
                                Text("1 min").tag(1)
                                Text("2 min").tag(2)
                                Text("5 min").tag(5)
                                Text("10 min").tag(10)
                            }
                            Text("Les différents motifs sont des suites de commandes « trouver bracelet ». Leur rendu réel reste à tester.")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                    }.disabled(active)
                    if active {
                        Button("Arrêter la session") { model.stop() }
                            .buttonStyle(.borderedProminent)
                        Button("Arrêter les rappels") { link.cancelSomniBandAlarm() }
                            .disabled(!link.sleepAlarmTriggered)
                    } else {
                        Button("Démarrer le suivi natif") { start() }
                            .buttonStyle(.borderedProminent)
                            .disabled(!canStart)
                    }
                    Button(action: exportJournal) {
                        Label("Enregistrer le journal Xiaomi (.json)", systemImage: "square.and.arrow.up")
                    }.disabled(readings.isEmpty)
                    if let exportError {
                        Text(exportError).font(.caption).foregroundStyle(.red)
                    }
                    HStack {
                        Text("Réponses 2/78 : \(readings.filter { $0.origin.contains("2/78") }.count)")
                        Spacer()
                        Text("Notifications 2/79 : \(readings.filter { $0.origin.contains("2/79") }.count)")
                    }.font(.caption).foregroundStyle(.secondary)
                    Text("IMPORTANT : connexion de test sur iPhone au premier plan. Une mise en veille, déconnexion ou pause iOS peut empêcher les vibrations au bon moment. Conserve une alarme classique indépendante. Ne dissocie pas et ne réinitialise pas ta montre.")
                        .font(.caption).foregroundStyle(.red)
                    if !readings.isEmpty {
                        GroupBox("Journal natif") {
                            VStack(alignment: .leading, spacing: 8) {
                                ForEach(Array(readings.suffix(20).reversed())) { r in
                                    HStack {
                                        Text(r.receivedAt.formatted(date: .omitted, time: .standard)).monospacedDigit()
                                        Spacer()
                                        Text(label(r.asleep))
                                        Text(r.origin).font(.caption).foregroundStyle(.secondary)
                                    }.font(.footnote)
                                    Divider()
                                }
                            }
                        }
                    }
                }.padding(20)
            }
            .navigationTitle("SomniBand · Live")
            .navigationBarTitleDisplayMode(.inline)
        }
        .onReceive(ticker) { clock = $0 }
        .fileExporter(isPresented: $isExporting,
                      document: exportDocument,
                      contentType: .json,
                      defaultFilename: "SomniBand-etats-Xiaomi") { result in
            if case .failure(let error) = result {
                exportError = "Enregistrement impossible : \(error.localizedDescription)"
            }
        }
    }
}
