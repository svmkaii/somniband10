import importlib.util
import tempfile
import subprocess
import sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]
script=root/'freeband-extension'/'installer_diagnostic.py'
spec=importlib.util.spec_from_file_location('installer_diagnostic',script)
mod=importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
band_src='''enum Purpose: Equatable { case check, sync, live, send([Data]) }
    static let liveLimit: TimeInterval = 120
    @Published private(set) var deviceState: MiAuth.DeviceState?
        deviceState = nil
        fileStage = .idle
        sendCommand(MiAuth.systemGet(78), encrypted: true)
        if case .send(let commands) = purpose {
        case (2, 78), (2, 79):
            if let state = MiAuth.deviceState(command) { deviceState = state }
            if let id = self.target?.id { self.onFinish?(id, outcome) }
    // MARK: activity files
'''
view_src='''    @State private var notifying = false
                ListCard {
                    NavigationLink(value: Route.settings) {
                        ListRow(title: String(localized: "Freeband settings"), systemImage: "gearshape", showsDivider: false)
                    }
                    .buttonStyle(.fbRow)
                }
            }
            .padding(.horizontal, FBSpace.gutter)
        .sheet(isPresented: $notifying) { NotifySheet(band: band) }
'''
patched=mod.bandlink_patch(band_src)
assert 'sleepReadings.append(item)' in patched
assert 'scheduleSleepProbePoll(thisRun)' in patched
assert 'self.purpose != .sleepProbe' in patched
assert 'recordNativeSleepState(command, subtype: subtype)' in patched
assert 'MiAuth.systemGet(78)' in patched
assert 'live, sleepProbe, send' in patched
assert 'SomniBandSleepProbeSheet' in mod.bandview_patch(view_src)
try:
    mod.bandlink_patch('wrong version')
    raise AssertionError('incorrect anchor accepted')
except RuntimeError: pass
with tempfile.TemporaryDirectory() as td:
    base=Path(td)/'freeband'/'ios'/'Freeband'
    p1=base/'Band'/'BandLink.swift';p2=base/'UI'/'Band'/'BandView.swift'
    for p,txt in [(p1,band_src),(p2,view_src)]:
        p.parent.mkdir(parents=True,exist_ok=True);p.write_text(txt)
    run=lambda *args: subprocess.run([sys.executable,str(script),str(Path(td)/'freeband'),*args],capture_output=True,text=True)
    assert run('--check').returncode==0
    assert p1.read_text()==band_src
    assert run().returncode==0
    assert (p2.parent/'SomniBandSleepProbeSheet.swift').exists()
    assert run().returncode!=0 # forbid installing twice
    assert run('--revert').returncode==0
    assert p1.read_text()==band_src and p2.read_text()==view_src
    assert not (p2.parent/'SomniBandSleepProbeSheet.swift').exists()
print('Tests patch et restauration réussis')
