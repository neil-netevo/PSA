import { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Download, Mail, Copy, Check, ChevronRight, Monitor,
  User, MapPin, Terminal, Package, Send, RefreshCw, Usb
} from "lucide-react";

const STEPS = ["Client", "Location", "Platform", "Deploy"];

// Strip non-printable / non-ASCII garbage from base64-decoded tenant names
function sanitizeName(raw) {
  if (!raw) return "";
  // Remove anything outside printable ASCII range, then trim
  return raw.replace(/[^\x20-\x7E]/g, "").trim();
}

export default function RMMOnboarding({ clients }) {
  const [step, setStep] = useState(0);
  const [tenants, setTenants] = useState([]);
  const [locations, setLocations] = useState([]);
  const [rmmUrl, setRmmUrl] = useState("");
  const [loading, setLoading] = useState(true);

  // Selections
  const [selectedTenant, setSelectedTenant] = useState(null);
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [selectedPlatform, setSelectedPlatform] = useState(null);
  const [clientEmail, setClientEmail] = useState("");
  const [clientName, setClientName] = useState("");
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [tenantSearch, setTenantSearch] = useState("");

  useEffect(() => {
    loadDeployInfo();
  }, []);

  const loadDeployInfo = async () => {
    setLoading(true);
    const res = await base44.functions.invoke("netlockMySQL", { action: "get_deploy_info" });
    setTenants(res.data?.tenants || []);
    setLocations(res.data?.locations || []);
    setRmmUrl(res.data?.rmmUrl || "");
    setLoading(false);
  };

  const filteredTenants = tenants
    .map(t => ({ ...t, display_name: sanitizeName(t.name_decoded || t.name) }))
    .filter(t => !tenantSearch || t.display_name.toLowerCase().includes(tenantSearch.toLowerCase()));

  const tenantLocations = selectedTenant
    ? locations.filter(l => l.tenant_id === selectedTenant.id)
    : [];

  // Match base44 client to auto-fill email
  const matchedClient = selectedTenant
    ? clients.find(c => c.netlock_tenant_id === String(selectedTenant.id))
    : null;

  useEffect(() => {
    if (matchedClient) {
      setClientEmail(matchedClient.email || "");
      setClientName(matchedClient.company_name || matchedClient.first_name || "");
    }
  }, [matchedClient]);

  const getTenantDisplayName = () => selectedTenant ? sanitizeName(selectedTenant.name_decoded || selectedTenant.name) : "";

  const getUsbPrepScript = () => {
    if (!selectedTenant || !selectedLocation) return "";
    const tenantId = selectedTenant.id;
    const locationId = selectedLocation.id;
    const baseUrl = rmmUrl.replace(/\/$/, "");
    return `@echo off
REM NetLock USB Drive Prep Script - Run on YOUR machine as Administrator
REM This script copies the agent + creates install.bat on the USB drive

echo.
echo  Preparing USB Drive for NetLock RMM Deployment
echo  Client   : ${getTenantDisplayName()}
echo  Location : ${selectedLocation.name}
echo.

REM --- Find USB drive (looks for removable drives) ---
set USBDRIVE=
for %%d in (D E F G H I J K L M N) do (
  if exist %%d:\ (
    for /f "tokens=2 delims==" %%t in ('wmic logicaldisk where "DeviceID='%%d:'" get DriveType /value') do (
      if "%%t"=="2" set USBDRIVE=%%d:
    )
  )
)

if "%USBDRIVE%"=="" (
  set /p USBDRIVE=Could not auto-detect USB. Enter drive letter (e.g. E:): 
)

echo Using USB drive: %USBDRIVE%

REM --- Copy agent installer from local store ---
set SRCDIR=C:\clickIT\rmm
if not exist "%SRCDIR%" (
  echo ERROR: Source folder %SRCDIR% not found!
  pause & exit /b 1
)

echo Copying RMM agent installer to USB...
copy /Y "%SRCDIR%\rmmagent.exe" "%USBDRIVE%\rmmagent.exe"
if errorlevel 1 (
  echo ERROR: Failed to copy agent. Check %SRCDIR%\rmmagent.exe exists.
  pause & exit /b 1
)

REM --- Write install.bat to USB ---
echo Writing install.bat to USB...
(
echo @echo off
echo REM NetLock RMM Agent - Auto-Installer
echo REM Client   : ${getTenantDisplayName()}
echo REM Location : ${selectedLocation.name}
echo.
echo set SERVER=${baseUrl}
echo set TENANT_ID=${tenantId}
echo set LOCATION_ID=${locationId}
echo.
echo echo Installing NetLock RMM Agent...
echo echo Client   : ${getTenantDisplayName()}
echo echo Location : ${selectedLocation.name}
echo.
echo REM Try online download first, fall back to USB local copy
echo powershell -Command "Test-Connection 8.8.8.8 -Count 1 -Quiet" ^>nul 2^>^&1
echo if errorlevel 1 goto OFFLINE
echo :ONLINE
echo echo Downloading latest agent from server...
echo powershell -Command "Invoke-WebRequest -Uri '%SERVER%/api/agent/download?platform=windows^&tenant=%TENANT_ID%^&location=%LOCATION_ID%' -OutFile '%TEMP%\rmmagent.exe'"
echo "%TEMP%\rmmagent.exe" /silent /tenant:%TENANT_ID% /location:%LOCATION_ID% /server:%SERVER%
echo goto DONE
echo :OFFLINE
echo echo No internet - using local USB copy...
echo "%~dp0rmmagent.exe" /silent /tenant:%TENANT_ID% /location:%LOCATION_ID% /server:%SERVER%
echo :DONE
echo echo.
echo echo Installation complete! Device will appear in RMM console shortly.
echo pause
) > "%USBDRIVE%\install.bat"

echo.
echo  USB drive is ready!
echo  Files on USB:
echo    rmmagent.exe  - Agent installer
echo    install.bat   - Auto-installer script
echo.
echo  Hand the USB to the client and ask them to right-click install.bat and Run as Administrator.
echo.
pause`;
  };

  const getInstallScript = () => {
    if (!rmmUrl || !selectedTenant || !selectedLocation || !selectedPlatform) return "";
    const baseUrl = rmmUrl.replace(/\/$/, "");
    const tenantId = selectedTenant.id;
    const locationId = selectedLocation.id;

    if (selectedPlatform === "windows") {
      return `# NetLock RMM Agent - Windows Installer
# Client: ${getTenantDisplayName()} | Location: ${selectedLocation.name}

$AgentUrl = "${baseUrl}/api/agent/download?platform=windows&tenant=${tenantId}&location=${locationId}"
$OutPath = "$env:TEMP\\netlockagent.exe"

Write-Host "Downloading NetLock RMM Agent..."
Invoke-WebRequest -Uri $AgentUrl -OutFile $OutPath
Write-Host "Installing..."
Start-Process -FilePath $OutPath -ArgumentList "/silent /tenant:${tenantId} /location:${locationId} /server:${baseUrl}" -Wait
Write-Host "Installation complete. The device will appear in the RMM console shortly."`;
    }

    if (selectedPlatform === "linux") {
      return `#!/bin/bash
# NetLock RMM Agent - Linux Installer
# Client: ${getTenantDisplayName()} | Location: ${selectedLocation.name}

AGENT_URL="${baseUrl}/api/agent/download?platform=linux&tenant=${tenantId}&location=${locationId}"
echo "Downloading NetLock RMM Agent..."
curl -fsSL "$AGENT_URL" -o /tmp/netlockagent.sh
chmod +x /tmp/netlockagent.sh
echo "Installing..."
sudo /tmp/netlockagent.sh --tenant ${tenantId} --location ${locationId} --server ${baseUrl}
echo "Installation complete."`;
    }

    if (selectedPlatform === "macos") {
      return `#!/bin/bash
# NetLock RMM Agent - macOS Installer
# Client: ${getTenantDisplayName()} | Location: ${selectedLocation.name}

AGENT_URL="${baseUrl}/api/agent/download?platform=macos&tenant=${tenantId}&location=${locationId}"
echo "Downloading NetLock RMM Agent..."
curl -fsSL "$AGENT_URL" -o /tmp/netlockagent.pkg
echo "Installing (you may be prompted for your password)..."
sudo installer -pkg /tmp/netlockagent.pkg -target / \
  -applyChoiceChangesXML /dev/stdin <<< "<choices><choice id='tenant' value='${tenantId}'/><choice id='location' value='${locationId}'/></choices>"
echo "Installation complete."`;
    }

    if (selectedPlatform === "usb") {
      return getUsbPrepScript();
    }

    return "";
  };

  const getEmailBody = () => {
    const script = getInstallScript();
    const platformLabel = { windows: "Windows (PowerShell)", linux: "Linux (Bash)", macos: "macOS (Terminal)" }[selectedPlatform] || "";
    return `Dear ${clientName || "Team"},

We're setting up remote monitoring and management for your devices. Please follow the steps below to install the RMM agent.

CLIENT: ${getTenantDisplayName()}
LOCATION: ${selectedLocation?.name}
PLATFORM: ${platformLabel}

━━━━━━━━━━━━━━━━━━━━━━━━━━
INSTALLATION INSTRUCTIONS
━━━━━━━━━━━━━━━━━━━━━━━━━━

${selectedPlatform === "windows"
  ? `1. Open PowerShell as Administrator (right-click Start → Windows PowerShell (Admin))
2. Copy and paste the script below and press Enter:`
  : `1. Open a Terminal window
2. Copy and paste the script below and press Enter:`}

---
${script}
---

Once complete, the device will automatically appear in our management console within a few minutes.

If you have any issues, please don't hesitate to contact us.

Kind regards`;
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(getInstallScript());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSendEmail = async () => {
    if (!clientEmail) return;
    setSending(true);
    await base44.integrations.Core.SendEmail({
      to: clientEmail,
      subject: `RMM Agent Installation Instructions - ${selectedTenant?.name_decoded}`,
      body: getEmailBody(),
    });
    setSending(false);
    setSent(true);
  };

  const reset = () => {
    setStep(0);
    setSelectedTenant(null);
    setSelectedLocation(null);
    setSelectedPlatform(null);
    setClientEmail("");
    setClientName("");
    setSent(false);
    setTenantSearch("");
  };

  const PLATFORMS = [
    { id: "windows", label: "Windows", icon: "🪟", desc: "PowerShell script (Admin)" },
    { id: "linux", label: "Linux", icon: "🐧", desc: "Bash shell script" },
    { id: "macos", label: "macOS", icon: "🍎", desc: "Terminal script" },
    { id: "usb", label: "USB Drive", icon: "💾", desc: "Portable installer package" },
  ];

  if (loading) return (
    <div className="flex items-center justify-center py-16">
      <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Progress */}
      <div className="flex items-center gap-2">
        {STEPS.map((s, i) => (
          <div key={s} className="flex items-center gap-2 flex-1">
            <div className={`flex items-center gap-1.5 ${i <= step ? "text-primary" : "text-muted-foreground"}`}>
              <div className={`h-6 w-6 rounded-full flex items-center justify-center text-xs font-bold border-2 transition-colors
                ${i < step ? "bg-primary border-primary text-primary-foreground"
                  : i === step ? "border-primary text-primary"
                  : "border-muted-foreground/30"}`}>
                {i < step ? <Check className="h-3 w-3" /> : i + 1}
              </div>
              <span className="text-xs font-medium hidden sm:block">{s}</span>
            </div>
            {i < STEPS.length - 1 && <div className={`flex-1 h-px ${i < step ? "bg-primary" : "bg-border"}`} />}
          </div>
        ))}
      </div>

      {/* Step 0 - Select Client/Tenant */}
      {step === 0 && (
        <StepCard title="Select Client" icon={<User className="h-5 w-5 text-blue-500" />}>
          <input
            className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-background mb-3"
            placeholder="Search tenants..."
            value={tenantSearch}
            onChange={e => setTenantSearch(e.target.value)}
          />
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {filteredTenants.map(t => {
            const linked = clients.find(c => c.netlock_tenant_id === String(t.id));
            return (
              <button key={t.id}
                onClick={() => { setSelectedTenant(t); setStep(1); }}
                className={`w-full flex items-center justify-between p-3 rounded-lg border transition-colors text-left hover:border-primary hover:bg-primary/5
                  ${selectedTenant?.id === t.id ? "border-primary bg-primary/5" : "border-border"}`}>
                <div>
                  <p className="text-sm font-medium">{t.display_name}</p>
                  {linked && <p className="text-xs text-muted-foreground">{linked.company_name}</p>}
                </div>
                <div className="flex items-center gap-2">
                  {linked && <Badge className="bg-green-100 text-green-700 text-xs border-green-200">Linked</Badge>}
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </div>
              </button>
            );
            })}
            {filteredTenants.length === 0 && <p className="text-sm text-muted-foreground text-center py-4">No tenants found.</p>}
          </div>
        </StepCard>
      )}

      {/* Step 1 - Select Location */}
      {step === 1 && (
        <StepCard title={`Location for: ${selectedTenant?.name_decoded}`} icon={<MapPin className="h-5 w-5 text-purple-500" />}>
          {tenantLocations.length === 0
            ? <p className="text-sm text-muted-foreground py-4 text-center">No locations set up for this tenant. Add one in the Manage tab first.</p>
            : (
              <div className="space-y-2">
                {tenantLocations.map(loc => (
                  <button key={loc.id}
                    onClick={() => { setSelectedLocation(loc); setStep(2); }}
                    className="w-full flex items-center justify-between p-3 rounded-lg border border-border hover:border-primary hover:bg-primary/5 transition-colors text-left">
                    <div>
                      <p className="text-sm font-medium">{loc.name}</p>
                      {loc.description && <p className="text-xs text-muted-foreground">{loc.description}</p>}
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </button>
                ))}
              </div>
            )}
          <Button variant="outline" size="sm" className="mt-3" onClick={() => setStep(0)}>← Back</Button>
        </StepCard>
      )}

      {/* Step 2 - Select Platform */}
      {step === 2 && (
        <StepCard title="Target Platform" icon={<Monitor className="h-5 w-5 text-green-500" />}>
          <div className="grid grid-cols-3 gap-3">
            {PLATFORMS.map(p => (
              <button key={p.id}
                onClick={() => { setSelectedPlatform(p.id); setStep(3); }}
                className="flex flex-col items-center gap-2 p-4 rounded-xl border border-border hover:border-primary hover:bg-primary/5 transition-colors">
                <span className="text-3xl">{p.icon}</span>
                <span className="text-sm font-medium">{p.label}</span>
                <span className="text-xs text-muted-foreground text-center">{p.desc}</span>
              </button>
            ))}
          </div>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => setStep(1)}>← Back</Button>
        </StepCard>
      )}

      {/* Step 3 - Deploy */}
      {step === 3 && (
        <StepCard title="Deployment Package" icon={<Package className="h-5 w-5 text-orange-500" />}>
          {/* Summary */}
          <div className="flex flex-wrap gap-2 mb-4">
            <Badge variant="outline" className="gap-1"><User className="h-3 w-3" />{getTenantDisplayName()}</Badge>
            <Badge variant="outline" className="gap-1"><MapPin className="h-3 w-3" />{selectedLocation?.name}</Badge>
            <Badge variant="outline" className="gap-1"><Monitor className="h-3 w-3" />
              {PLATFORMS.find(p => p.id === selectedPlatform)?.label}
            </Badge>
          </div>

          {/* Script */}
          <div className="relative">
            <pre className="bg-slate-900 text-green-400 rounded-xl p-4 text-xs overflow-x-auto whitespace-pre-wrap font-mono max-h-64">
              {getInstallScript()}
            </pre>
            <button
              onClick={handleCopy}
              className="absolute top-2 right-2 bg-slate-700 hover:bg-slate-600 text-white rounded-md px-2 py-1 text-xs flex items-center gap-1 transition-colors">
              {copied ? <><Check className="h-3 w-3" /> Copied</> : <><Copy className="h-3 w-3" /> Copy</>}
            </button>
          </div>

          {/* USB Instructions */}
          {selectedPlatform === "usb" && (
            <div className="mt-4 border border-blue-200 bg-blue-50 rounded-xl p-4 space-y-2">
              <p className="text-sm font-semibold text-blue-800 flex items-center gap-2"><Usb className="h-4 w-4" /> How to use this script</p>
              <ol className="text-sm text-blue-700 space-y-1 list-decimal list-inside">
                <li>Copy the script above and save it as <code className="bg-blue-100 px-1 rounded font-mono text-xs">prep_usb.bat</code> on <strong>your own machine</strong>.</li>
                <li>Plug in the USB drive.</li>
                <li>Right-click <code className="bg-blue-100 px-1 rounded font-mono text-xs">prep_usb.bat</code> and <strong>Run as Administrator</strong>.</li>
                <li>The script copies <code className="bg-blue-100 px-1 rounded font-mono text-xs">rmmagent.exe</code> from <code className="bg-blue-100 px-1 rounded font-mono text-xs">C:\clickIT\rmm</code> and writes <code className="bg-blue-100 px-1 rounded font-mono text-xs">install.bat</code> to the USB root.</li>
                <li>Hand the USB to the client — they right-click <code className="bg-blue-100 px-1 rounded font-mono text-xs">install.bat</code> → <strong>Run as Administrator</strong>.</li>
              </ol>
              <p className="text-xs text-blue-600 mt-1">The generated <code className="bg-blue-100 px-1 rounded font-mono text-xs">install.bat</code> supports both online (downloads latest) and offline (uses USB copy) modes automatically.</p>
            </div>
          )}

          {/* Email section */}
          {!sent ? (
            <div className="mt-4 border border-border rounded-xl p-4 space-y-3">
              <p className="text-sm font-medium flex items-center gap-2"><Mail className="h-4 w-4" /> Send Instructions by Email</p>
              <div className="grid grid-cols-2 gap-2">
                <input className="border border-border rounded-lg px-3 py-2 text-sm bg-background" placeholder="Contact name" value={clientName} onChange={e => setClientName(e.target.value)} />
                <input className="border border-border rounded-lg px-3 py-2 text-sm bg-background" placeholder="Email address *" type="email" value={clientEmail} onChange={e => setClientEmail(e.target.value)} />
              </div>
              <Button onClick={handleSendEmail} disabled={!clientEmail || sending} className="gap-2 w-full">
                {sending ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {sending ? "Sending..." : "Send Installation Instructions"}
              </Button>
            </div>
          ) : (
            <div className="mt-4 bg-green-50 border border-green-200 rounded-xl p-4 flex items-center gap-3">
              <Check className="h-5 w-5 text-green-600 flex-shrink-0" />
              <div>
                <p className="text-sm font-medium text-green-700">Instructions sent!</p>
                <p className="text-xs text-green-600">Email sent to {clientEmail}</p>
              </div>
            </div>
          )}

          <div className="flex gap-2 mt-3">
            <Button variant="outline" size="sm" onClick={() => setStep(2)}>← Back</Button>
            <Button variant="outline" size="sm" onClick={reset} className="ml-auto">Start New Onboarding</Button>
          </div>
        </StepCard>
      )}
    </div>
  );
}

function StepCard({ title, icon, children }) {
  return (
    <div className="border border-border rounded-2xl bg-card p-6 space-y-4">
      <div className="flex items-center gap-3">
        <div className="h-9 w-9 rounded-xl bg-muted flex items-center justify-center">{icon}</div>
        <h3 className="font-semibold text-base">{title}</h3>
      </div>
      {children}
    </div>
  );
}