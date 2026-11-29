export const platformOptions = [
  {
    id: 'windows',
    name: 'Windows',
    type: 'Desktop',
    description: 'Install the staff workspace on Windows, or use the web portal with any MWOS account.',
    installer: {
      url: '/downloads/packages/MWOS-Desktop-1.0.0-Windows-x64-Internet-Setup.exe',
      label: 'Download Windows installer',
      instructions: 'For clinic staff on 64-bit Windows. Run the installer while connected to the internet. Setup downloads about 106 MB. Open MWOS Desktop from Start and sign in with your staff account.',
    },
    browser: 'Microsoft Edge or Google Chrome',
    steps: [
      'Open this page in Microsoft Edge or Google Chrome on Windows.',
      'Choose Install MWOS below when available, or use the browser menu: Apps → Install this site as an app (Edge), or Cast, save and share → Install page as app (Chrome).',
      'Confirm installation. Open MWOS from your Start menu and sign in with your existing account.',
    ],
  },
  {
    id: 'android',
    name: 'Android',
    type: 'Mobile',
    description: 'Install MWOS Web to open the clinic portal from your Android home screen.',
    installer: {
      url: '/downloads/packages/MWOS-Web-1.0.0-Android.apk',
      label: 'Download Android APK',
      instructions: 'MWOS Web edition for Android 6 or later. Open the downloaded APK and choose Install. Open MWOS Web from your apps to sign in through your browser. An internet connection is required.',
    },
    browser: 'Google Chrome',
    steps: [
      'Open this page in Google Chrome on your Android phone.',
      'Choose Install MWOS below when available. You can also open the browser menu (⋮), then choose Add to Home screen → Install.',
      'Open the MWOS icon on your home screen and sign in. Allow camera and microphone access when joining a consultation.',
    ],
  },
]
