import React, { useState } from "react";
import {
  Alert,
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { COLORS } from "@/theme/tokens";
import { AvatarCircle, OutlineButton, PrimaryButton } from "@/components/UiPrimitives";

export function ProfileScreen() {
  const { meToday, signOut, apiBaseUrl, updateApiUrl } = useAuth();
  const [infoSection, setInfoSection] = useState<"placement" | "schedule" | "privacy" | "server" | null>(null);
  const [serverDraft, setServerDraft] = useState(apiBaseUrl);

  function confirmSignOut() {
    Alert.alert("Keluar dari akun?", "Anda harus masuk kembali untuk melanjutkan presensi.", [
      { text: "Batal", style: "cancel" },
      { text: "Ya, keluar", style: "destructive", onPress: () => void signOut() }
    ]);
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.pageTitle}>Profil</Text>

        {meToday && (
          <View style={styles.profileBanner}>
            <AvatarCircle name={meToday.actor.fullName} size={48} />
            <View style={{ flex: 1 }}>
              <Text style={styles.bannerCode}>{meToday.actor.internCode ?? "Peserta Magang"}</Text>
              <Text style={styles.bannerName}>{meToday.actor.fullName}</Text>
              <Text style={styles.bannerEmail}>{meToday.actor.email}</Text>
            </View>
          </View>
        )}

        <View style={styles.menuGroup}>
          <TouchableOpacity style={styles.menuRow} onPress={() => setInfoSection("placement")}>
            <View>
              <Text style={styles.menuTitle}>Penempatan magang</Text>
              <Text style={styles.menuSub}>{meToday?.location?.name ?? "Unit Non-ERP, Pangkalpinang"}</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.menuRow} onPress={() => setInfoSection("schedule")}>
            <View>
              <Text style={styles.menuTitle}>Jadwal kerja</Text>
              <Text style={styles.menuSub}>
                {meToday
                  ? `${meToday.schedule.checkInTime.slice(0, 5)} – ${meToday.schedule.checkOutTime.slice(0, 5)} WIB`
                  : "Senin hingga Jumat"}
              </Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.menuRow} onPress={() => setInfoSection("privacy")}>
            <View>
              <Text style={styles.menuTitle}>Privasi & izin perangkat</Text>
              <Text style={styles.menuSub}>Penggunaan foto langsung & GPS saat presensi</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.menuRow, { borderBottomWidth: 0 }]}
            onPress={() => {
              setServerDraft(apiBaseUrl);
              setInfoSection("server");
            }}
          >
            <View>
              <Text style={styles.menuTitle}>Alamat Server API</Text>
              <Text style={styles.menuSub}>{apiBaseUrl}</Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </TouchableOpacity>
        </View>

        <OutlineButton
          title="Keluar dari akun"
          danger
          onPress={confirmSignOut}
          style={{ marginTop: 18 }}
        />
      </ScrollView>

      <Modal
        visible={infoSection !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setInfoSection(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {infoSection === "placement" && meToday && (
              <>
                <Text style={styles.modalTitle}>Penempatan magang</Text>
                <Text style={styles.modalLine}>Nama: {meToday.actor.fullName}</Text>
                <Text style={styles.modalLine}>Mentor: {meToday.internship.mentor?.full_name ?? "—"}</Text>
                <Text style={styles.modalLine}>Lokasi aktif: {meToday.location?.name ?? "—"}</Text>
                <Text style={styles.modalLine}>
                  Periode: {meToday.internship.startDate} s.d. {meToday.internship.endDate}
                </Text>
                <Text style={styles.modalLine}>Status akses: {meToday.internship.accessMode}</Text>
              </>
            )}

            {infoSection === "schedule" && meToday && (
              <>
                <Text style={styles.modalTitle}>Jadwal kerja berlaku</Text>
                <Text style={styles.modalLine}>
                  Jam masuk: {meToday.schedule.checkInTime.slice(0, 5)} WIB
                </Text>
                <Text style={styles.modalLine}>
                  Jam pulang: {meToday.schedule.checkOutTime.slice(0, 5)} WIB
                </Text>
                <Text style={styles.modalLine}>
                  Toleransi terlambat: {meToday.schedule.lateToleranceMinutes} menit
                </Text>
              </>
            )}

            {infoSection === "privacy" && (
              <>
                <Text style={styles.modalTitle}>Privasi foto & lokasi</Text>
                <Text style={styles.modalLine}>
                  • Foto kamera disterilkan dari metadata EXIF GPS dan disimpan di bucket privat Supabase.
                </Text>
                <Text style={styles.modalLine}>
                  • Lokasi hanya diambil sekali saat menekan tombol presensi, tidak di latar belakang.
                </Text>
                <TouchableOpacity
                  onPress={() => Linking.openSettings()}
                  style={{ marginTop: 8, marginBottom: 6 }}
                >
                  <Text style={{ color: COLORS.teal, fontWeight: "700", fontSize: 13.5 }}>
                    Buka pengaturan izin HP →
                  </Text>
                </TouchableOpacity>
              </>
            )}

            {infoSection === "server" && (
              <>
                <Text style={styles.modalTitle}>Ubah alamat Server API</Text>
                <TextInput
                  style={styles.input}
                  autoCapitalize="none"
                  value={serverDraft}
                  onChangeText={setServerDraft}
                  placeholder="http://192.168.1.10:3000"
                />
                <PrimaryButton
                  title="Simpan"
                  onPress={async () => {
                    await updateApiUrl(serverDraft);
                    setInfoSection(null);
                  }}
                />
              </>
            )}

            {infoSection !== "server" && (
              <PrimaryButton
                title="Tutup"
                onPress={() => setInfoSection(null)}
                style={{ marginTop: 14 }}
              />
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.surface },
  scroll: { padding: 20, paddingBottom: 36 },
  pageTitle: { fontSize: 22, fontWeight: "700", color: COLORS.textPrimary, marginBottom: 14 },
  profileBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: COLORS.navy,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16
  },
  bannerCode: { fontSize: 11.5, fontWeight: "700", color: COLORS.gold },
  bannerName: { fontSize: 17, fontWeight: "700", color: COLORS.white, marginTop: 2 },
  bannerEmail: { fontSize: 12.5, color: "rgba(255,255,255,0.75)", marginTop: 2 },
  menuGroup: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 14
  },
  menuRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border
  },
  menuTitle: { fontSize: 14.5, fontWeight: "700", color: COLORS.textPrimary },
  menuSub: { fontSize: 12.5, color: COLORS.textSecondary, marginTop: 2 },
  chevron: { fontSize: 22, color: COLORS.textSecondary },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(25, 38, 90, 0.45)",
    justifyContent: "center",
    padding: 20
  },
  modalCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 20
  },
  modalTitle: { fontSize: 17, fontWeight: "700", color: COLORS.textPrimary, marginBottom: 10 },
  modalLine: { fontSize: 13.5, color: COLORS.textSecondary, marginBottom: 6, lineHeight: 20 },
  input: {
    height: 46,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    marginBottom: 12,
    color: COLORS.textPrimary
  }
});
