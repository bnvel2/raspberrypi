/*
 * son_pc.exe - capture du son du PC (WASAPI loopback) pour ecran-rec
 *
 * Enregistre ce qui sort des haut-parleurs (périphérique de lecture par défaut),
 * sans « Mixage stéréo ». Le son est envoyé en PCM brut à ffmpeg via TCP local.
 *
 *   son_pc.exe --format          -> affiche "f32le 48000 2" (format du son) puis quitte
 *   son_pc.exe 127.0.0.1 PORT    -> se connecte à ffmpeg et envoie le son
 *
 * Quand rien ne joue, Windows n'envoie rien : on comble avec du silence pour que
 * le son reste synchronisé avec l'image.
 */
#define COBJMACROS
#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <initguid.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <mmreg.h>
#include <ksmedia.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

DEFINE_GUID(CLSID_MMDeviceEnumerator_, 0xBCDE0395, 0xE52F, 0x467C, 0x8E, 0x3D, 0xC4, 0x57, 0x92, 0x91, 0x69, 0x2E);
DEFINE_GUID(IID_IMMDeviceEnumerator_, 0xA95664D2, 0x9614, 0x4F35, 0xA7, 0x46, 0xDE, 0x8D, 0xB6, 0x36, 0x17, 0xE6);
DEFINE_GUID(IID_IAudioClient_, 0x1CB9AD4C, 0xDBFA, 0x4c32, 0xB1, 0x78, 0xC2, 0xF5, 0x68, 0xA7, 0x03, 0xB2);
DEFINE_GUID(IID_IAudioCaptureClient_, 0xC8ADBD64, 0xE71E, 0x48a0, 0xA4, 0xDE, 0x18, 0x5C, 0x39, 0x5C, 0xD3, 0x17);
DEFINE_GUID(SUBTYPE_FLOAT_, 0x00000003, 0x0000, 0x0010, 0x80, 0x00, 0x00, 0xaa, 0x00, 0x38, 0x9b, 0x71);

static int erreur(const char *m, HRESULT hr) {
    fprintf(stderr, "son_pc: %s (0x%08lx)\n", m, (unsigned long)hr);
    return 1;
}

int main(int argc, char **argv) {
    HRESULT hr;
    IMMDeviceEnumerator *enumr = NULL;
    IMMDevice *dev = NULL;
    IAudioClient *client = NULL;
    IAudioCaptureClient *capture = NULL;
    WAVEFORMATEX *fmt = NULL;

    hr = CoInitializeEx(NULL, COINIT_MULTITHREADED);
    if (FAILED(hr)) return erreur("CoInitializeEx", hr);
    hr = CoCreateInstance(&CLSID_MMDeviceEnumerator_, NULL, CLSCTX_ALL, &IID_IMMDeviceEnumerator_, (void **)&enumr);
    if (FAILED(hr)) return erreur("MMDeviceEnumerator", hr);
    hr = IMMDeviceEnumerator_GetDefaultAudioEndpoint(enumr, eRender, eConsole, &dev);
    if (FAILED(hr)) return erreur("aucune sortie son par defaut", hr);
    hr = IMMDevice_Activate(dev, &IID_IAudioClient_, CLSCTX_ALL, NULL, (void **)&client);
    if (FAILED(hr)) return erreur("Activate", hr);
    hr = IAudioClient_GetMixFormat(client, &fmt);
    if (FAILED(hr)) return erreur("GetMixFormat", hr);

    int is_float = 0;
    if (fmt->wFormatTag == WAVE_FORMAT_IEEE_FLOAT) is_float = 1;
    else if (fmt->wFormatTag == WAVE_FORMAT_EXTENSIBLE &&
             IsEqualGUID(&((WAVEFORMATEXTENSIBLE *)fmt)->SubFormat, &SUBTYPE_FLOAT_)) is_float = 1;
    const char *nom_fmt;
    if (is_float && fmt->wBitsPerSample == 32) nom_fmt = "f32le";
    else if (!is_float && fmt->wBitsPerSample == 16) nom_fmt = "s16le";
    else if (!is_float && fmt->wBitsPerSample == 32) nom_fmt = "s32le";
    else if (!is_float && fmt->wBitsPerSample == 24) nom_fmt = "s24le";
    else return erreur("format audio non gere", (HRESULT)fmt->wBitsPerSample);

    const unsigned rate = fmt->nSamplesPerSec, ch = fmt->nChannels, bloc = fmt->nBlockAlign;

    if (argc >= 2 && strcmp(argv[1], "--format") == 0) {
        printf("%s %u %u\n", nom_fmt, rate, ch);
        return 0;
    }
    if (argc < 3) {
        fprintf(stderr, "usage: son_pc.exe --format | son_pc.exe HOTE PORT\n");
        return 2;
    }

    /* Connexion à ffmpeg (qui écoute), avec plusieurs essais */
    WSADATA wsa;
    WSAStartup(MAKEWORD(2, 2), &wsa);
    SOCKET s = INVALID_SOCKET;
    struct sockaddr_in adr;
    memset(&adr, 0, sizeof adr);
    adr.sin_family = AF_INET;
    adr.sin_port = htons((unsigned short)atoi(argv[2]));
    inet_pton(AF_INET, argv[1], &adr.sin_addr);
    for (int essai = 0; essai < 150; essai++) {          /* jusqu'à 15 s */
        s = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
        if (connect(s, (struct sockaddr *)&adr, sizeof adr) == 0) break;
        closesocket(s);
        s = INVALID_SOCKET;
        Sleep(100);
    }
    if (s == INVALID_SOCKET) return erreur("connexion a ffmpeg impossible", 0);
    int un = 1;
    setsockopt(s, IPPROTO_TCP, TCP_NODELAY, (const char *)&un, sizeof un);

    hr = IAudioClient_Initialize(client, AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK,
                                 10000000 /* 1 s de tampon */, 0, fmt, NULL);
    if (FAILED(hr)) return erreur("Initialize loopback", hr);
    hr = IAudioClient_GetService(client, &IID_IAudioCaptureClient_, (void **)&capture);
    if (FAILED(hr)) return erreur("GetService", hr);
    hr = IAudioClient_Start(client);
    if (FAILED(hr)) return erreur("Start", hr);

    LARGE_INTEGER freq, t0, t;
    QueryPerformanceFrequency(&freq);
    QueryPerformanceCounter(&t0);
    unsigned long long ecrites = 0;                       /* trames envoyées */
    const size_t max_silence = (size_t)rate * bloc;        /* 1 s */
    char *zeros = (char *)calloc(1, max_silence);
    if (!zeros) return erreur("memoire", 0);

#define ENVOYER(ptr, n) do { \
        const char *p_ = (const char *)(ptr); int r_ = (int)(n); \
        while (r_ > 0) { int k_ = send(s, p_, r_, 0); if (k_ <= 0) goto fin; p_ += k_; r_ -= k_; } \
    } while (0)

    for (;;) {
        Sleep(10);
        UINT32 paquet = 0;
        while (SUCCEEDED(IAudioCaptureClient_GetNextPacketSize(capture, &paquet)) && paquet > 0) {
            BYTE *data;
            UINT32 n;
            DWORD flags;
            hr = IAudioCaptureClient_GetBuffer(capture, &data, &n, &flags, NULL, NULL);
            if (FAILED(hr)) goto fin;
            size_t octets = (size_t)n * bloc;
            if (flags & AUDCLNT_BUFFERFLAGS_SILENT) {
                while (octets > 0) {
                    size_t k = octets < max_silence ? octets : max_silence;
                    ENVOYER(zeros, k);
                    octets -= k;
                }
            } else {
                ENVOYER(data, octets);
            }
            ecrites += n;
            IAudioCaptureClient_ReleaseBuffer(capture, n);
        }
        /* Rien ne joue : Windows ne fournit rien -> on ajoute du silence */
        QueryPerformanceCounter(&t);
        unsigned long long attendues =
            (unsigned long long)((double)(t.QuadPart - t0.QuadPart) / (double)freq.QuadPart * rate);
        if (attendues > ecrites + rate / 20) {             /* retard > 50 ms */
            unsigned long long manque = attendues - ecrites;
            while (manque > 0) {
                unsigned long long k = manque < rate ? manque : rate;
                ENVOYER(zeros, (size_t)k * bloc);
                manque -= k;
                ecrites += k;
            }
        }
    }
fin:
    IAudioClient_Stop(client);
    closesocket(s);
    WSACleanup();
    return 0;
}
