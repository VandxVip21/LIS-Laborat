"""Contoh pesan seperti yang dikirim alat sungguhan. Dipakai simulator (`lis alat simulasi`) dan tes.

Bentuknya mengikuti contoh di manual host interface masing-masing vendor; nilai hasil fiktif.
"""
from lis.alat.astm import waktu_astm


def astm_sysmex(barcode: str) -> str:
    """Sysmex XN/XS: barcode di O-4 '^^barcode^B', kode tes '^^^^WBC^1'."""
    t = waktu_astm()
    return "\r".join([
        "H|\\^&|||XN-350^00-21^11001^^^^12345678||||||||E1394-97",
        "P|1|||||||F",
        f"O|1||^^{barcode}^B|^^^^WBC\\^^^^RBC\\^^^^HGB\\^^^^HCT\\^^^^PLT|||||||N||||||||||||||F",
        f"R|1|^^^^WBC^1|3.10|10*3/uL||L||||||{t}",
        f"R|2|^^^^RBC^1|4.52|10*6/uL||N||||||{t}",
        f"R|3|^^^^HGB^1|12.4|g/dL||N||||||{t}",
        f"R|4|^^^^HCT^1|44.8|%||H||||||{t}",
        f"R|5|^^^^PLT^1|18|10*3/uL||L||||||{t}",
        "L|1|N",
    ]) + "\r"


def astm_query(barcode: str) -> str:
    """Host query: alat menanyakan daftar tes untuk barcode yang baru dibaca."""
    return "\r".join([
        "H|\\^&|||XN-350^00-21^11001^^^^12345678||||||||E1394-97",
        f"Q|1|^^{barcode}^B||^^^ALL||||||||O",
        "L|1|N",
    ]) + "\r"


def astm_kimia(barcode: str) -> str:
    """Kimia/imun umum (Erba XL, cobas c111, Maglumi, DiaSys): barcode di O-3, kode tes '^^^GLU'."""
    t = waktu_astm()
    return "\r".join([
        "H|\\^&|||XL-200^1.0|||||||P|E1394-97",
        "P|1||045821||Siti Aminah||19720315|F",
        f"O|1|{barcode}||^^^GLU\\^^^CHOL|R||||||N||||Serum",
        f"R|1|^^^GLU|118|mg/dL|70-140|N||F||||{t}",
        f"R|2|^^^CHOL|245|mg/dL|<200|H||F||||{t}",
        "L|1|N",
    ]) + "\r"


def hl7_mindray_bs(barcode: str) -> str:
    """Mindray BS-series (kimia): OBX-3 nomor/kode tes, OBX-4 nama tes."""
    t = waktu_astm()
    return "\r".join([
        f"MSH|^~\\&|BS-240|Mindray|||{t}||ORU^R01|{t}01|P|2.3.1||||0||ASCII|||",
        "PID|1||045821^^^^MR||Siti Aminah||19720315000000|F",
        f"OBR|1|{barcode}|{barcode}|Mindray^BS-240|N|{t}|{t}|||||||{t}|Serum|||||||||||||||||||||||||||||||||",
        f"OBX|1|NM|GLU|Glukosa|118|mg/dL|70-140|N|||F||118|{t}||||",
    ]) + "\r"


def hl7_mindray_bc(barcode: str) -> str:
    """Mindray BC-series (hematologi): OBX-3 'LOINC^nama^LN', disertai OBX mode sampel (IS) dan histogram (ED)."""
    t = waktu_astm()
    return "\r".join([
        f"MSH|^~\\&|Mindray|BC-5380|||{t}||ORU^R01|{t}02|P|2.3.1||||||UNICODE",
        "PID|1||045821^^^^MR||^Siti Aminah||19720315|Female",
        "PV1|1",
        f"OBR|1||{barcode}|00001^Automated Count^99MRC||{t}|||||||||||||||||HM||||||||admin",
        "OBX|1|IS|08001^Take Mode^99MRC||O||||||F",
        "OBX|2|IS|08002^Blood Mode^99MRC||W||||||F",
        "OBX|3|NM|30525-0^Age^LN||54|yr|||||F",
        "OBX|4|NM|6690-2^WBC^LN||3.10|10*3/uL|4.00-10.00|L|||F",
        "OBX|5|NM|718-7^HGB^LN||12.4|g/dL|12.0-15.0|N|||F",
        "OBX|6|NM|4544-3^HCT^LN||44.8|%|37.0-43.0|H|||F",
        "OBX|7|NM|777-3^PLT^LN||18|10*3/uL|150-400|L|||F",
        "OBX|8|ED|15000^RBC Histogram. BMP^99MRC||^Image^BMP^Base64^Qk0=||||||F",
        "OBX|9|NM|15050^RBC Histogram. Left Line^99MRC||12||||||F",
    ]) + "\r"
