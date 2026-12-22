import Foundation

/// Compteur basé EXCLUSIVEMENT sur les états de sommeil envoyés par Xiaomi.
/// Aucun calcul depuis l'accéléromètre ou une estimation par immobilité.
struct SomniBandNativeCounter: Equatable {
    private(set) var sleepSeconds: TimeInterval = 0
    private(set) var observedAt: Date?
    private(set) var asleep: Bool?
    private(set) var worn: Bool?
    private(set) var gapCount = 0
    private(set) var acceptedReadings = 0

    /// Évite de compter arbitrairement 8 h après une déconnexion Bluetooth ou suspension iOS.
    static let maxConfirmedGap: TimeInterval = 90

    mutating func ingest(at date: Date, asleep nextAsleep: Bool?, worn nextWorn: Bool?) {
        guard let nextAsleep else {
            // Un paquet sans état de sommeil ne confirme pas la continuité du sommeil.
            observedAt = nil
            asleep = nil
            worn = nil
            return
        }
        if let last = observedAt {
            let interval = date.timeIntervalSince(last)
            if interval > 0 && interval <= Self.maxConfirmedGap {
                if asleep == true && worn == true { sleepSeconds += interval }
            } else if interval > Self.maxConfirmedGap {
                gapCount += 1
            }
        }
        observedAt = date
        asleep = nextAsleep
        worn = nextWorn
        acceptedReadings += 1
    }

    func reached(_ minutes: Int) -> Bool {
        sleepSeconds >= TimeInterval(max(1, minutes)) * 60
    }

    func isFresh(at now: Date) -> Bool {
        guard let observedAt else { return false }
        return now.timeIntervalSince(observedAt) <= Self.maxConfirmedGap
    }
}
