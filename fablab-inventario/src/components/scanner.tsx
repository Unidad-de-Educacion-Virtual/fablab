// Lector de Data Matrix con la cámara (expo-camera). Devuelve el texto leído,
// que la app busca como `codigo` exacto.
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useDisposicion } from '@/hooks/use-disposicion';
import { useTheme } from '@/hooks/use-theme';

const RETICLE_SIZE = 72;
// Tiempo que se mantiene el modo "enfocar una vez" antes de volver al continuo.
const REFOCUS_LOCK_MS = 700;

export function Scanner({ onScanned }: { onScanned: (data: string) => void }) {
  const theme = useTheme();
  const { escritorio } = useDisposicion();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [autofocus, setAutofocus] = useState<'on' | 'off'>('off');
  const [reticle, setReticle] = useState<{ x: number; y: number } | null>(null);
  const [reticleOpacity] = useState(() => new Animated.Value(0));
  const [reticleScale] = useState(() => new Animated.Value(1));
  const refocusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cameraBoxRef = useRef<View>(null);
  const cajaRef = useRef({ width: 0, height: 0 });

  useEffect(
    () => () => {
      if (refocusTimer.current) clearTimeout(refocusTimer.current);
    },
    [],
  );

  function dibujarReticula(x: number, y: number) {
    const { width, height } = cajaRef.current;
    const left = width > 0 ? Math.min(Math.max(x - RETICLE_SIZE / 2, 0), width - RETICLE_SIZE) : x - RETICLE_SIZE / 2;
    const top = height > 0 ? Math.min(Math.max(y - RETICLE_SIZE / 2, 0), height - RETICLE_SIZE) : y - RETICLE_SIZE / 2;
    setReticle({ x: left, y: top });

    reticleOpacity.stopAnimation();
    reticleOpacity.setValue(1);
    reticleScale.setValue(1.5);
    Animated.parallel([
      Animated.timing(reticleOpacity, { toValue: 0, duration: 800, useNativeDriver: true }),
      Animated.timing(reticleScale, { toValue: 1, duration: 320, useNativeDriver: true }),
    ]).start();
  }

  // expo-camera no expone foco por coordenada: alternar `autofocus` a 'on' dispara
  // un ciclo de autofoco y volver a 'off' restaura el enfoque continuo. El "off"
  // previo garantiza que el cambio de prop se note aunque ya estuviera en 'on'.
  function handleFocusTap(event: GestureResponderEvent) {
    // En web locationX/Y puede faltar (el nativo de react-native-web no siempre
    // los trae) — se cae a pageX/pageY relativos a la caja medida en pantalla.
    const native = event.nativeEvent as typeof event.nativeEvent & { clientX?: number; clientY?: number; offsetX?: number; offsetY?: number };

    if (Platform.OS === 'web') {
      // react-native-web no siempre trae locationX/Y: usar coordenadas de página
      // relativas a la caja medida en pantalla.
      const pageX = native.pageX ?? native.clientX;
      const pageY = native.pageY ?? native.clientY;
      if (typeof pageX === 'number' && typeof pageY === 'number' && cameraBoxRef.current) {
        cameraBoxRef.current.measureInWindow((boxX, boxY) => dibujarReticula(pageX - boxX, pageY - boxY));
      } else {
        dibujarReticula(native.offsetX ?? 0, native.offsetY ?? 0);
      }
    } else {
      dibujarReticula(native.locationX, native.locationY);
    }

    if (refocusTimer.current) clearTimeout(refocusTimer.current);
    setAutofocus('off');
    refocusTimer.current = setTimeout(() => {
      setAutofocus('on');
      refocusTimer.current = setTimeout(() => setAutofocus('off'), REFOCUS_LOCK_MS);
    }, 16);
  }

  if (!permission) return null;

  if (!permission.granted) {
    return (
      <View style={[styles.permissionBox, escritorio && styles.permissionBoxEscritorio, { borderColor: `${theme.accent}44`, backgroundColor: `${theme.accent}0F` }]}>
        <View style={styles.permissionIcono}><CameraIcon /></View>
        <View style={styles.permissionTexto}>
          <ThemedText type="smallBold">Permiso de cámara</ThemedText>
          <ThemedText themeColor="textSecondary" type="small" style={styles.permissionText}>
            Se necesita para leer la etiqueta Data Matrix del elemento.
          </ThemedText>
        </View>
        <Pressable accessibilityRole="button" onPress={requestPermission} style={({ pressed }) => [styles.permissionButton, pressed && styles.pressed]}>
          <ThemedText style={styles.permissionButtonLabel}>Permitir cámara</ThemedText>
        </Pressable>
      </View>
    );
  }

  return (
    <View
      ref={cameraBoxRef}
      onLayout={(event) => {
        cajaRef.current = event.nativeEvent.layout;
      }}
      style={styles.cameraBox}
    >
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        autofocus={autofocus}
        barcodeScannerSettings={{ barcodeTypes: ['datamatrix'] }}
        onBarcodeScanned={
          scanned
            ? undefined
            : ({ data }) => {
                setScanned(true);
                onScanned(data);
              }
        }
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Enfocar cámara"
        onPress={handleFocusTap}
        style={StyleSheet.absoluteFill}
      />
      {reticle && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.reticle,
            { left: reticle.x, top: reticle.y, opacity: reticleOpacity, transform: [{ scale: reticleScale }] },
          ]}
        />
      )}
      {scanned && (
        <Pressable accessibilityRole="button" onPress={() => setScanned(false)} style={styles.rescanButton}>
          <ThemedText style={styles.rescanLabel}>Escanear otro</ThemedText>
        </Pressable>
      )}
    </View>
  );
}

function CameraIcon() {
  return (
    <Svg width="20" height="20" viewBox="0 0 24 24" fill="none">
      <Path d="M4 9a2 2 0 0 1 2-2h1.4l.9-1.5A1 1 0 0 1 9.2 5h5.6a1 1 0 0 1 .9.5L16.6 7H18a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" stroke="#FFFFFF" strokeWidth="1.8" strokeLinejoin="round" />
      <Circle cx="12" cy="12.5" r="3" stroke="#FFFFFF" strokeWidth="1.8" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  cameraBox: { width: '100%', aspectRatio: 1, borderRadius: 12, overflow: 'hidden' },
  // Aviso de permiso: caja con el acento del tema, icono, explicación y botón.
  permissionBox: { gap: Spacing.two, alignItems: 'flex-start', borderWidth: 1, borderRadius: 12, padding: Spacing.three },
  permissionBoxEscritorio: { flexDirection: 'row', alignItems: 'center' },
  permissionIcono: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#C8102E', alignItems: 'center', justifyContent: 'center' },
  permissionTexto: { flex: 1, minWidth: 0, gap: Spacing.half },
  permissionText: { lineHeight: 19 },
  permissionButton: { minHeight: 40, borderRadius: 8, backgroundColor: '#C8102E', alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.three },
  permissionButtonLabel: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  rescanButton: { position: 'absolute', bottom: Spacing.two, alignSelf: 'center', minHeight: 40, borderRadius: 8, backgroundColor: '#C8102E', alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.three },
  rescanLabel: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  pressed: { opacity: 0.78 },
  reticle: {
    position: 'absolute',
    width: RETICLE_SIZE,
    height: RETICLE_SIZE,
    borderWidth: 2,
    borderColor: '#FFD400',
    borderRadius: 10,
  },
});
