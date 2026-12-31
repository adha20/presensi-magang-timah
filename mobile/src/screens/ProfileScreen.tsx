import Svg, { Path } from "react-native-svg";
import React, { useState } from "react";
import {
  Linking,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { COLORS } from "@/theme/tokens";
import { AvatarCircle, PrimaryButton } from "@/components/UiPrimitives";

function ProfileMenuIcon({
  type,
}: {
  type: "placement" | "schedule" | "privacy" | "server" | "help";
}) {
  const paths = {
    placement:
      "M3 21h18M5 21V7h5V3h9v18M8 10h1M8 14h1M13 7h3M13 11h3M13 15h3M13 21v-3h3v3",
    schedule:
      "M7 3v4M17 3v4M3 10h18M5 5h14a2 2 0 0 1 2 2v13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a2 2 0 0 1 2-2ZM7 14h2M12 14h2M7 17h2",
    privacy: "M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3ZM8 12l3 3 5-6",
    server:
      "M5 3h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM5 13h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2ZM7 7h.01M7 17h.01M11 7h6M11 17h6",
    help: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 17h.01",
  };

  return (
    <Svg width={22} height={22} viewBox="0 0 24 24">
      <Path
        d={paths[type]}
        fill="none"
        stroke={COLORS.slate}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function ProfileChevron() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path
        d="M9 6l6 6-6 6"
        fill="none"
        stroke={COLORS.textSecondary}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function ProfileModalHeader({
  type,
  title,
}: {
  type: "placement" | "schedule" | "privacy" | "server" | "help";
  title: string;
}) {
  return (
    <View style={styles.detailModalHeader}>
      <View style={styles.detailModalIcon}>
        <ProfileMenuIcon type={type} />
      </View>

      <Text style={styles.detailModalTitle}>{title}</Text>
    </View>
  );
}

function ProfileInfoRow({
  label,
  value,
  last = false,
}: {
  label: string;
  value: string;
  last?: boolean;
}) {
  return (
    <View style={[styles.detailInfoRow, last && { borderBottomWidth: 0 }]}>
      <Text style={styles.detailInfoLabel}>{label}</Text>

      <Text style={styles.detailInfoValue}>{value}</Text>
    </View>
  );
}

export function ProfileScreen() {
  const { meToday, signOut, apiBaseUrl, updateApiUrl } = useAuth();
  const [infoSection, setInfoSection] = useState<
    "placement" | "schedule" | "privacy" | "server" | "help" | null
  >(null);
  const [serverDraft, setServerDraft] = useState(apiBaseUrl);
  const [logoutVisible, setLogoutVisible] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  function confirmSignOut() {
    setLogoutError(null);
    setLogoutVisible(true);
  }

  async function handleSignOut() {
    if (loggingOut) return;

    setLoggingOut(true);
    setLogoutError(null);

    try {
      await signOut();
      setLogoutVisible(false);
    } catch {
      setLogoutError("Gagal keluar dari akun. Silakan coba kembali.");
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.pageTitle}>Profil</Text>

        {meToday && (
          <View style={styles.profileBanner}>
            {/* Ornamen gelombang */}
            <View style={styles.bannerDecoration} pointerEvents="none">
              <Svg
                width="100%"
                height="100%"
                viewBox="0 0 340 110"
                preserveAspectRatio="none"
              >
                {Array.from({ length: 8 }, (_, i) => (
                  <Path
                    key={i}
                    d={`M140 ${129 - i * 4}
                        C205 ${65 - i * 4}
                        253 ${125 - i * 4}
                        345 ${78 - i * 4}`}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeOpacity={0.15}
                    strokeWidth={0.7}
                  />
                ))}
              </Svg>
            </View>

            <AvatarCircle name={meToday.actor.fullName} size={56} />

            <View style={styles.profileIdentity}>
              <Text style={styles.bannerCode}>
                {meToday.actor.internCode ?? "Peserta Magang"}
              </Text>

              <Text style={styles.bannerName}>{meToday.actor.fullName}</Text>

              <Text style={styles.bannerEmail}>{meToday.actor.email}</Text>
            </View>
          </View>
        )}

        <View style={styles.menuGroup}>
          {/* Penempatan magang */}
          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.7}
            accessibilityRole="button"
            onPress={() => setInfoSection("placement")}
          >
            <ProfileMenuIcon type="placement" />

            <View style={styles.menuContent}>
              <Text style={styles.menuTitle}>Penempatan magang</Text>

              <Text style={styles.menuSub}>
                {meToday?.location?.name ?? "Lokasi belum tersedia"}
              </Text>
            </View>

            <ProfileChevron />
          </TouchableOpacity>

          <View style={styles.menuDivider} />

          {/* Jadwal kerja */}
          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.7}
            accessibilityRole="button"
            onPress={() => setInfoSection("schedule")}
          >
            <ProfileMenuIcon type="schedule" />

            <View style={styles.menuContent}>
              <Text style={styles.menuTitle}>Jadwal kerja</Text>

              <Text style={styles.menuSub}>
                {meToday
                  ? `${meToday.schedule.checkInTime.slice(0, 5)} – ${meToday.schedule.checkOutTime.slice(0, 5)} WIB`
                  : "Jadwal belum tersedia"}
              </Text>
            </View>

            <ProfileChevron />
          </TouchableOpacity>

          <View style={styles.menuDivider} />

          {/* Privasi dan izin */}
          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.7}
            accessibilityRole="button"
            onPress={() => setInfoSection("privacy")}
          >
            <ProfileMenuIcon type="privacy" />

            <View style={styles.menuContent}>
              <Text style={styles.menuTitle}>Privasi & izin</Text>

              <Text style={styles.menuSub}>Penggunaan foto dan lokasi</Text>
            </View>

            <ProfileChevron />
          </TouchableOpacity>

          <View style={styles.menuDivider} />

          {/* Pusat bantuan */}
          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.7}
            accessibilityRole="button"
            onPress={() => setInfoSection("help")}
          >
            <ProfileMenuIcon type="help" />

            <View style={styles.menuContent}>
              <Text style={styles.menuTitle}>Pusat bantuan</Text>

              <Text style={styles.menuSub}>Presensi, jurnal, dan koreksi</Text>
            </View>

            <ProfileChevron />
          </TouchableOpacity>

          <View style={styles.menuDivider} />

          {/* Konfigurasi server */}
          <TouchableOpacity
            style={styles.menuRow}
            activeOpacity={0.7}
            accessibilityRole="button"
            onPress={() => {
              setServerDraft(apiBaseUrl);
              setInfoSection("server");
            }}
          >
            <ProfileMenuIcon type="server" />

            <View style={styles.menuContent}>
              <Text style={styles.menuTitle}>Alamat Server API</Text>

              <Text style={styles.menuSub}>{apiBaseUrl}</Text>
            </View>

            <ProfileChevron />
          </TouchableOpacity>
        </View>

        <View style={styles.logoutContainer}>
          <TouchableOpacity
            style={styles.logoutButton}
            activeOpacity={0.75}
            accessibilityRole="button"
            onPress={confirmSignOut}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
              <Path
                d="M10 3H5A2 2 0 0 0 3 5V19A2 2 0 0 0 5 21H10M9 12H21M16 7L21 12L16 17"
                stroke={COLORS.red}
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>

            <Text style={styles.logoutButtonText}>Keluar dari akun</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <Modal
        visible={infoSection !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setInfoSection(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {infoSection === "placement" && (
              <>
                <ProfileModalHeader
                  type="placement"
                  title="Penempatan magang"
                />

                <ProfileInfoRow
                  label="Nama peserta"
                  value={meToday?.actor.fullName ?? "—"}
                />

                <ProfileInfoRow
                  label="Mentor"
                  value={meToday?.internship.mentor?.full_name ?? "—"}
                />

                <ProfileInfoRow
                  label="Lokasi aktif"
                  value={meToday?.location?.name ?? "—"}
                />

                <ProfileInfoRow
                  label="Periode magang"
                  value={
                    meToday
                      ? `${meToday.internship.startDate} s.d. ${meToday.internship.endDate}`
                      : "—"
                  }
                />

                <ProfileInfoRow
                  label="Status akses"
                  value={meToday?.internship.accessMode ?? "—"}
                  last
                />
              </>
            )}

            {infoSection === "schedule" && (
              <>
                <ProfileModalHeader type="schedule" title="Jadwal kerja" />

                <ProfileInfoRow
                  label="Jam masuk"
                  value={
                    meToday
                      ? `${meToday.schedule.checkInTime.slice(0, 5)} WIB`
                      : "—"
                  }
                />

                <ProfileInfoRow
                  label="Jam pulang"
                  value={
                    meToday
                      ? `${meToday.schedule.checkOutTime.slice(0, 5)} WIB`
                      : "—"
                  }
                />

                <ProfileInfoRow
                  label="Toleransi terlambat"
                  value={
                    meToday
                      ? `${meToday.schedule.lateToleranceMinutes} menit`
                      : "—"
                  }
                  last
                />
              </>
            )}

            {infoSection === "privacy" && (
              <>
                <ProfileModalHeader type="privacy" title="Privasi & izin" />

                <View style={styles.privacyItem}>
                  <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
                    <Path
                      d="M3 7H7L9 4H15L17 7H21V20H3V7ZM16 13A4 4 0 1 1 8 13A4 4 0 0 1 16 13Z"
                      stroke={COLORS.slate}
                      strokeWidth={1.6}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>

                  <View style={styles.privacyContent}>
                    <Text style={styles.privacyTitle}>Privasi foto</Text>

                    <Text style={styles.privacyDescription}>
                      Foto kamera disterilkan dari metadata EXIF GPS dan
                      disimpan di bucket privat Supabase.
                    </Text>
                  </View>
                </View>

                <View style={styles.privacyItem}>
                  <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
                    <Path
                      d="M20 10C20 16 12 22 12 22S4 16 4 10A8 8 0 1 1 20 10ZM15 10A3 3 0 1 1 9 10A3 3 0 0 1 15 10Z"
                      stroke={COLORS.slate}
                      strokeWidth={1.6}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>

                  <View style={styles.privacyContent}>
                    <Text style={styles.privacyTitle}>Penggunaan lokasi</Text>

                    <Text style={styles.privacyDescription}>
                      Lokasi hanya diambil sekali saat menekan tombol presensi,
                      tidak di latar belakang.
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={styles.permissionButton}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  onPress={() => Linking.openSettings()}
                >
                  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                    <Path
                      d="M4 6H20M4 12H20M4 18H20M8 3V9M16 9V15M10 15V21"
                      stroke={COLORS.teal}
                      strokeWidth={1.8}
                      strokeLinecap="round"
                    />
                  </Svg>

                  <Text style={styles.permissionButtonText}>
                    Buka pengaturan izin HP
                  </Text>

                  <ProfileChevron />
                </TouchableOpacity>
              </>
            )}

            {infoSection === "help" && (
              <>
                <View style={styles.helpHeader}>
                  <View style={styles.helpIcon}>
                    <ProfileMenuIcon type="help" />
                  </View>

                  <Text style={styles.helpTitle}>Pusat bantuan</Text>
                </View>

                <Text style={styles.helpDescription}>
                  Panduan penggunaan aplikasi presensi magang.
                </Text>

                <View style={styles.helpItem}>
                  <Text style={styles.helpItemTitle}>Presensi</Text>
                  <Text style={styles.helpItemText}>
                    Pastikan kamera dan GPS aktif saat melakukan presensi.
                  </Text>
                </View>

                <View style={styles.helpItem}>
                  <Text style={styles.helpItemTitle}>Jurnal harian</Text>
                  <Text style={styles.helpItemText}>
                    Lengkapi jurnal kegiatan sesuai aktivitas magang.
                  </Text>
                </View>

                <View style={styles.helpItem}>
                  <Text style={styles.helpItemTitle}>Koreksi presensi</Text>
                  <Text style={styles.helpItemText}>
                    Ajukan koreksi maksimal 3 hari kerja.
                  </Text>
                </View>

                <View style={[styles.helpItem, { borderBottomWidth: 0 }]}>
                  <Text style={styles.helpItemTitle}>Izin dan sakit</Text>
                  <Text style={styles.helpItemText}>
                    Lengkapi alasan dan lampiran bukti pendukung.
                  </Text>
                </View>
              </>
            )}

            {infoSection === "server" && (
              <>
                <ProfileModalHeader type="server" title="Alamat Server API" />

                <Text style={styles.serverDescription}>
                  Konfigurasi alamat koneksi aplikasi dengan server.
                </Text>

                <Text style={styles.serverLabel}>Alamat server</Text>

                <TextInput
                  style={styles.input}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  value={serverDraft}
                  onChangeText={setServerDraft}
                  placeholder="http://192.168.1.10:3000"
                  accessibilityLabel="Alamat Server API"
                />

                <View style={styles.serverNotice}>
                  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                    <Path
                      d="M12 11V16M12 7.5V8M22 12A10 10 0 1 1 2 12A10 10 0 0 1 22 12Z"
                      stroke={COLORS.warning}
                      strokeWidth={1.7}
                      strokeLinecap="round"
                    />
                  </Svg>

                  <Text style={styles.serverNoticeText}>
                    Ubah alamat server hanya sesuai arahan tim pengembang.
                  </Text>
                </View>

                <PrimaryButton
                  title="Simpan"
                  onPress={async () => {
                    await updateApiUrl(serverDraft);
                    setInfoSection(null);
                  }}
                />

                <TouchableOpacity
                  style={styles.serverCancelButton}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  onPress={() => setInfoSection(null)}
                >
                  <Text style={styles.serverCancelText}>Batal</Text>
                </TouchableOpacity>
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
      <Modal
        visible={logoutVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!loggingOut) setLogoutVisible(false);
        }}
      >
        <View style={styles.logoutBackdrop}>
          <View style={styles.logoutModalCard}>
            <View style={styles.logoutModalIcon}>
              <Svg width={32} height={32} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M10 3H5A2 2 0 0 0 3 5V19A2 2 0 0 0 5 21H10M9 12H21M16 7L21 12L16 17"
                  stroke={COLORS.red}
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </View>

            <Text style={styles.logoutModalTitle}>Keluar dari akun?</Text>

            <Text style={styles.logoutModalDescription}>
              Sesi masuk di perangkat ini akan dihapus.
            </Text>

            {logoutError && (
              <Text style={styles.logoutError}>{logoutError}</Text>
            )}

            <View style={styles.logoutActionRow}>
              <TouchableOpacity
                style={styles.logoutCancelButton}
                activeOpacity={0.75}
                accessibilityRole="button"
                disabled={loggingOut}
                onPress={() => setLogoutVisible(false)}
              >
                <Text style={styles.logoutCancelText}>Batal</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.logoutConfirmButton,
                  loggingOut && { opacity: 0.6 },
                ]}
                activeOpacity={0.75}
                accessibilityRole="button"
                disabled={loggingOut}
                onPress={handleSignOut}
              >
                <Text style={styles.logoutConfirmText}>
                  {loggingOut ? "Memproses..." : "Keluar"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  privacyItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  privacyContent: {
    flex: 1,
  },
  privacyTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.navy,
    marginBottom: 5,
  },
  privacyDescription: {
    fontSize: 13,
    lineHeight: 21,
    color: COLORS.textSecondary,
  },
  permissionButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.highlight,
    borderRadius: 12,
    padding: 14,
    marginTop: 16,
  },
  permissionButtonText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.teal,
  },
  serverDescription: {
    fontSize: 13,
    lineHeight: 20,
    color: COLORS.textSecondary,
    marginBottom: 18,
  },
  serverLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  serverNotice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 12,
    backgroundColor: COLORS.warningBg,
    borderRadius: 10,
    marginBottom: 20,
  },
  serverNoticeText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 19,
    color: COLORS.warning,
  },
  serverCancelButton: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 10,
  },
  serverCancelText: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.navy,
  },
  detailModalHeader: {
    alignItems: "flex-start",
    gap: 12,
    marginBottom: 14,
  },
  detailModalIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: COLORS.highlight,
    alignItems: "center",
    justifyContent: "center",
  },
  detailModalTitle: {
    fontSize: 19,
    fontWeight: "700",
    color: COLORS.navy,
  },
  detailInfoRow: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  detailInfoLabel: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: 5,
  },
  detailInfoValue: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.textPrimary,
    lineHeight: 21,
  },
  logoutContainer: {
    marginTop: "auto",
    paddingTop: 28,
  },
  logoutButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    minHeight: 50,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 26,
    backgroundColor: COLORS.white,
  },
  logoutButtonText: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.red,
  },
  logoutBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    padding: 24,
  },
  logoutModalCard: {
    width: "100%",
    maxWidth: 400,
    alignSelf: "center",
    backgroundColor: COLORS.white,
    borderRadius: 24,
    padding: 24,
    alignItems: "center",
  },
  logoutModalIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: COLORS.dangerBg,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  logoutModalTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: COLORS.navy,
    textAlign: "center",
    marginBottom: 12,
  },
  logoutModalDescription: {
    fontSize: 14,
    lineHeight: 21,
    color: COLORS.slate,
    textAlign: "center",
    marginBottom: 24,
  },
  logoutError: {
    fontSize: 12.5,
    color: COLORS.danger,
    textAlign: "center",
    marginBottom: 12,
  },
  logoutActionRow: {
    flexDirection: "row",
    width: "100%",
    gap: 12,
  },
  logoutCancelButton: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 26,
    justifyContent: "center",
    alignItems: "center",
  },
  logoutCancelText: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.navy,
  },
  logoutConfirmButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 26,
    backgroundColor: COLORS.red,
    justifyContent: "center",
    alignItems: "center",
  },
  logoutConfirmText: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.white,
  },
  helpHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },
  helpIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: COLORS.highlight,
    justifyContent: "center",
    alignItems: "center",
  },
  helpTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: "700",
    color: COLORS.navy,
  },
  helpDescription: {
    fontSize: 13,
    lineHeight: 20,
    color: COLORS.textSecondary,
    marginBottom: 8,
  },
  helpItem: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  helpItemTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.navy,
    marginBottom: 4,
  },
  helpItemText: {
    fontSize: 13,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  menuDivider: {
    height: 1.5,
    backgroundColor: COLORS.border,
    marginLeft: 38,
    marginRight: 2,
  },
  safe: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  scroll: {
    flexGrow: 1,
    padding: 20,
    paddingBottom: 24,
  },
  pageTitle: {
    fontSize: 28,
    fontWeight: "700",
    color: COLORS.navy,
    marginBottom: 16,
  },
  profileBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: COLORS.slate,
    borderRadius: 14,
    padding: 16,
    minHeight: 110,
    marginBottom: 24,
    position: "relative",
    overflow: "hidden",
  },
  bannerDecoration: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  profileIdentity: {
    flex: 1,
    minWidth: 0,
  },
  bannerCode: {
    fontSize: 11.5,
    fontWeight: "600",
    color: "#F0E7BD",
    marginBottom: 4,
  },
  bannerName: {
    fontSize: 16,
    fontWeight: "700",
    color: COLORS.white,
    lineHeight: 22,
  },
  bannerEmail: {
    fontSize: 12.5,
    color: "rgba(255,255,255,0.85)",
    lineHeight: 18,
    marginTop: 3,
  },
  menuGroup: {
    backgroundColor: COLORS.white,
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 72,
    paddingVertical: 14,
    paddingHorizontal: 2,
  },
  menuContent: {
    flex: 1,
    minWidth: 0,
  },
  menuTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.navy,
    lineHeight: 20,
  },
  menuSub: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    lineHeight: 18,
    marginTop: 3,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(25, 38, 90, 0.45)",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 400,
    alignSelf: "center",
    backgroundColor: COLORS.white,
    borderRadius: 24,
    padding: 24,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
    backgroundColor: COLORS.surface,
    fontSize: 13.5,
    color: COLORS.textPrimary,
  },
});
