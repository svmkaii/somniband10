#!/usr/bin/env python3
"""Apply/revert a reversible sleep-state diagnostic to cobanov/freeband iOS source.
Never writes to a band or modifies a firmware. Requires a locally cloned Freeband repo.
"""
from __future__ import annotations
import argparse
from pathlib import Path
import shutil
import sys

ROOT = Path(__file__).resolve().parent
PATCH_MARKER = 'SomniBand native monitor v0.6'


def replace_once(data: str, before: str, after: str, description: str) -> str:
    n = data.count(before)
    if n != 1:
        raise RuntimeError(f"{description}: attendu 1 ancrage dans Freeband, trouvé {n}. "
                           "La version du dépôt a changé ; aucune modification appliquée.")
    return data.replace(before, after, 1)


def bandlink_patch(s: str) -> str:
    if PATCH_MARKER in s:
        raise RuntimeError('SomniBand déjà présent, ne pas installer deux fois.')
    s = replace_once(s,
        'enum Purpose: Equatable { case check, sync, live, send([Data]) }',
        'enum Purpose: Equatable { case check, sync, live, sleepProbe, send([Data]) }',
        'objet de session')
    s = replace_once(s,
        '    static let liveLimit: TimeInterval = 120',
        '    static let liveLimit: TimeInterval = 120\n'
        '    static let sleepProbeLimit: TimeInterval = 15 * 60 * 60 // expérimental, PAS garanti en arrière-plan',
        'durée')
    s = replace_once(s,
        '    @Published private(set) var deviceState: MiAuth.DeviceState?',
        '''    @Published private(set) var deviceState: MiAuth.DeviceState?

    // SomniBand native monitor v0.6. Observations du PROTOCOLE NATIF, pas des phases historiques.
    // Journal en mémoire, sans clé, adresse MAC ni données personnelles d'identification.
    struct SleepReading: Identifiable, Codable {
        let id: UUID
        let receivedAt: Date
        let origin: String // 2/78 = sollicité ; 2/79 = notification spontanée
        let asleep: Bool?
        let worn: Bool?
    }
    @Published private(set) var sleepReadings: [SleepReading] = []
    @Published private(set) var sleepCounter = SomniBandNativeCounter()
    @Published private(set) var sleepAlarmTriggered = false
    @Published private(set) var sleepAlarmCyclesSent = 0
    private var somniGoalMinutes = 480
    private var somniPattern = 1
    private var somniRepetitions = 3
    private var somniRepeatMinutes = 2
    private var somniAlertAllowed = true''',
        'structure des observations')
    s = replace_once(s,
        '        deviceState = nil\n        fileStage = .idle',
        '        deviceState = nil\n        sleepReadings = []\n        sleepCounter = SomniBandNativeCounter()\n        sleepAlarmTriggered = false\n        sleepAlarmCyclesSent = 0\n        somniAlertAllowed = true\n        fileStage = .idle',
        'initialisation du diagnostic')
    s = replace_once(s,
        '        sendCommand(MiAuth.systemGet(78), encrypted: true)\n        if case .send(let commands) = purpose {',
        '''        sendCommand(MiAuth.systemGet(78), encrypted: true)
        if purpose == .sleepProbe {
            // N'interroge QUE l'état Xiaomi déjà calculé par le bracelet.
            // Pas de captation de mouvement, pas de fichier d'activité, pas d'écriture firmware.
            phase = .live
            note("SomniBand: état natif toutes les 30 s, session expérimentale")
            let thisRun = run
            scheduleSleepProbePoll(thisRun)
            after(Self.sleepProbeLimit, thisRun) { [weak self] in
                guard let self, self.active else { return }
                self.note("SomniBand: limite de 15 heures atteinte")
                self.finish()
            }
            return
        }
        if case .send(let commands) = purpose {''',
        'démarrage de session')
    s = replace_once(s,
        '        case (2, 78), (2, 79):\n            if let state = MiAuth.deviceState(command) { deviceState = state }',
        '''        case (2, 78), (2, 79):
            if let state = MiAuth.deviceState(command) { deviceState = state }
            if purpose == .sleepProbe { recordNativeSleepState(command, subtype: subtype) }''',
        'réception des messages Xiaomi')
    # Ne jamais marquer ce diagnostic comme une synchronisation de santé réussie.
    s = replace_once(s,
        '            if let id = self.target?.id { self.onFinish?(id, outcome) }',
        '            if self.purpose != .sleepProbe, let id = self.target?.id { self.onFinish?(id, outcome) }',
        'fin du diagnostic sans marqueur de synchronisation')
    anchor = '    // MARK: activity files\n'
    functions = '''    // MARK: SomniBand : lecture native du statut de sommeil

    /// Réglages utilisateur. N'écrit rien sur le firmware de la montre.
    func configureSomniBand(goalMinutes: Int, pattern: Int, repetitions: Int, intervalMinutes: Int) {
        guard !active else { return }
        somniGoalMinutes = min(720, max(1, goalMinutes))
        somniPattern = min(3, max(0, pattern))
        somniRepetitions = min(10, max(1, repetitions))
        somniRepeatMinutes = min(10, max(1, intervalMinutes))
    }

    func cancelSomniBandAlarm() {
        somniAlertAllowed = false
        if active && authed && purpose == .sleepProbe {
            sendCommand(MiAuth.findBandCommand(start: false), encrypted: true)
        }
    }

    /// 'Find band' = vibration expérimentale. Pas de contrôle d'intensité garanti.
    private func scheduleSomniBandAlarmCycle(_ index: Int, sessionRun: Int) {
        guard run == sessionRun, active, authed, purpose == .sleepProbe,
              somniAlertAllowed, index < somniRepetitions else { return }
        sleepAlarmCyclesSent = index + 1
        let count = [2, 3, 2, 5][somniPattern]
        let onTime: TimeInterval = [0.18, 0.4, 0.75, 0.75][somniPattern]
        let between: TimeInterval = [0.3, 0.28, 0.3, 0.2][somniPattern]
        for i in 0..<count {
            after(Double(i) * (onTime + between), sessionRun) { [weak self] in
                guard let self, self.active, self.authed, self.somniAlertAllowed,
                      self.purpose == .sleepProbe else { return }
                self.sendCommand(MiAuth.findBandCommand(start: true), encrypted: true)
                self.after(onTime, sessionRun) { [weak self] in
                    guard let self, self.active, self.authed,
                          self.purpose == .sleepProbe else { return }
                    self.sendCommand(MiAuth.findBandCommand(start: false), encrypted: true)
                }
            }
        }
        if index + 1 < somniRepetitions {
            after(Double(somniRepeatMinutes * 60), sessionRun) { [weak self] in
                self?.scheduleSomniBandAlarmCycle(index + 1, sessionRun: sessionRun)
            }
        }
    }

    private func scheduleSleepProbePoll(_ thisRun: Int) {
        after(30, thisRun) { [weak self] in
            guard let self, self.active, self.authed, self.purpose == .sleepProbe else { return }
            self.sendCommand(MiAuth.systemGet(78), encrypted: true)
            self.scheduleSleepProbePoll(thisRun)
        }
    }

    private func recordNativeSleepState(_ command: PBMessage, subtype: UInt64) {
        let sys = command.message(4)
        let values = subtype == 78 ? sys?.message(48) : sys?.message(49)
        let rawSleep = values?.varints[subtype == 78 ? 4 : 3]
        let rawWorn = values?.varints[subtype == 78 ? 3 : 2]
        // Inconnu ou champ absent = nil, JAMAIS transformé silencieusement en « éveillé ».
        let sleep: Bool? = rawSleep.flatMap { value in
            if subtype == 78 { return value <= 1 ? value == 1 : nil }
            if value == 1 { return true }
            if value == 2 { return false }
            return nil
        }
        let worn: Bool? = rawWorn.flatMap { value in
            if subtype == 78 { return value <= 1 ? value == 1 : nil }
            if value == 1 { return true }
            if value == 2 { return false }
            return nil
        }
        let item = SleepReading(
            id: UUID(), receivedAt: Date(), origin: subtype == 78 ? "2/78 · réponse" : "2/79 · notification",
            asleep: sleep, worn: worn
        )
        sleepReadings.append(item)
        sleepCounter.ingest(at: item.receivedAt, asleep: item.asleep, worn: item.worn)
        if !sleepAlarmTriggered && sleepCounter.reached(somniGoalMinutes) {
            sleepAlarmTriggered = true
            note("SomniBand: objectif atteint, début de l'alerte expérimentale")
            scheduleSomniBandAlarmCycle(0, sessionRun: run)
        }
        if sleepReadings.count > 5000 { sleepReadings.removeFirst(sleepReadings.count - 5000) }
        let status = sleep == nil ? "inconnu" : (sleep! ? "endormi" : "éveillé")
        note("SomniBand : \\(item.origin) état=\\(status), porté=\\(String(describing: worn))")
    }

'''
    s = replace_once(s,anchor,functions+anchor,'méthodes de diagnostic')
    return s


def bandview_patch(s: str) -> str:
    s = replace_once(s,
        '    @State private var notifying = false',
        '    @State private var notifying = false\n    @State private var sleepProbeOpen = false',
        'bouton diagnostic')
    before = '''                ListCard {
                    NavigationLink(value: Route.settings) {
                        ListRow(title: String(localized: "Freeband settings"), systemImage: "gearshape", showsDivider: false)
                    }
                    .buttonStyle(.fbRow)
                }
            }
            .padding(.horizontal, FBSpace.gutter)'''
    after = '''                ListCard {
                    Button { sleepProbeOpen = true } label: {
                        ListRow(title: "SomniBand · sommeil natif", systemImage: "moon.zzz", showsDivider: true)
                    }
                    .buttonStyle(.fbRow)
                    NavigationLink(value: Route.settings) {
                        ListRow(title: String(localized: "Freeband settings"), systemImage: "gearshape", showsDivider: false)
                    }
                    .buttonStyle(.fbRow)
                }
            }
            .padding(.horizontal, FBSpace.gutter)'''
    s=replace_once(s,before,after,'entrée de menu du diagnostic')
    s=replace_once(s,
        '        .sheet(isPresented: $notifying) { NotifySheet(band: band) }',
        '        .sheet(isPresented: $notifying) { NotifySheet(band: band) }\n'
        '        .sheet(isPresented: $sleepProbeOpen) { SomniBandSleepProbeSheet(band: band) }',
        'ouverture du diagnostic')
    return s


def main() -> int:
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('repo',type=Path,help='Dossier du clone local du dépôt cobanov/freeband')
    group=parser.add_mutually_exclusive_group()
    group.add_argument('--check',action='store_true',help='Contrôler compatibilité et chemins, sans écrire')
    group.add_argument('--revert',action='store_true',help='Restaurer les fichiers originaux .somniband-backup')
    args=parser.parse_args()
    repo=args.repo.resolve()
    base=repo/'ios'/'Freeband'
    bandlink=base/'Band'/'BandLink.swift'
    bandview=base/'UI'/'Band'/'BandView.swift'
    newsheet=base/'UI'/'Band'/'SomniBandSleepProbeSheet.swift'
    counter=base/'Band'/'SomniBandNativeCounter.swift'
    originals=[bandlink,bandview]
    for p in originals:
        if not p.is_file():
            print(f'ERREUR: fichier introuvable: {p}',file=sys.stderr)
            return 2
    if args.revert:
        for path in originals:
            backup=path.with_suffix(path.suffix+'.somniband-backup')
            if not backup.is_file():
                print(f'ERREUR: aucune sauvegarde: {backup}',file=sys.stderr)
                return 2
        for path in originals:
            backup=path.with_suffix(path.suffix+'.somniband-backup')
            shutil.copy2(backup,path)
            backup.unlink()
        if newsheet.exists(): newsheet.unlink()
        if counter.exists(): counter.unlink()
        print('Diagnostic retiré du clone Freeband. Ne modifie pas la montre.')
        return 0
    try:
        changes={bandlink:bandlink_patch(bandlink.read_text()),bandview:bandview_patch(bandview.read_text())}
        if newsheet.exists() or counter.exists():
            raise RuntimeError('La vue/compteur SomniBand existe déjà : aucune modification appliquée.')
    except Exception as e:
        print('STOP : '+str(e),file=sys.stderr)
        return 2
    if args.check:
        print('OK — ancres compatibles. Aucune écriture. Pas de connexion au bracelet.')
        return 0
    for path in originals:
        backup=path.with_suffix(path.suffix+'.somniband-backup')
        if backup.exists():
            print('STOP : sauvegarde déjà présente : '+str(backup),file=sys.stderr)
            return 2
    for path in originals: shutil.copy2(path,path.with_suffix(path.suffix+'.somniband-backup'))
    for path,data in changes.items(): path.write_text(data)
    shutil.copy2(ROOT/'SomniBandSleepProbeSheet.swift',newsheet)
    shutil.copy2(ROOT/'SomniBandNativeCounter.swift',counter)
    print('Extension SomniBand ajoutée aux sources Freeband (mac/iphone).')
    print('Ouvrir Freeband.xcodeproj dans Xcode puis compiler sur iPhone (pas la montre).' )
    print('Pour annuler : python3 installer_diagnostic.py <DÉPÔT_FREEBAND> --revert')
    return 0

if __name__=='__main__':
    raise SystemExit(main())
