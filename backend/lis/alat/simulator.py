"""Simulator alat: mengirim hasil (dan host query) ke middleware persis seperti alat sungguhan.
Port dari tools/simulator.js. Dipakai lewat `lis alat simulasi` dan oleh tes."""
import asyncio

from lis.alat.astm import AstmLink
from lis.alat.hl7 import MllpLink


async def kirim_astm(host: str, port: int, teks: str, tunggu_balasan: bool = False, batas: float = 10) -> str | None:
    """Kirim dengan handshake ENQ/ACK. tunggu_balasan=True untuk host query: kembalikan daftar tes dari LIS."""
    reader, writer = await asyncio.open_connection(host, port)
    link = AstmLink(writer.write, timeout=batas)
    balasan: asyncio.Future = asyncio.get_running_loop().create_future()
    link.on_pesan = lambda t: balasan.done() or balasan.set_result(t)

    async def baca():
        while data := await reader.read(4096):
            link.feed(data)

    pembaca = asyncio.create_task(baca())
    try:
        await link.kirim(teks)
        hasil = await asyncio.wait_for(balasan, batas) if tunggu_balasan else None
        await asyncio.sleep(0.1)
        return hasil
    finally:
        pembaca.cancel()
        writer.close()


async def kirim_hl7(host: str, port: int, teks: str, batas: float = 10) -> str:
    """Kirim satu pesan HL7 lewat MLLP, kembalikan ACK dari LIS."""
    reader, writer = await asyncio.open_connection(host, port)
    link = MllpLink(writer.write)
    ack: asyncio.Future = asyncio.get_running_loop().create_future()
    link.on_pesan = lambda t: ack.done() or ack.set_result(t)

    async def baca():
        while data := await reader.read(4096):
            link.feed(data)

    pembaca = asyncio.create_task(baca())
    try:
        link.kirim(teks)
        return await asyncio.wait_for(ack, batas)
    finally:
        pembaca.cancel()
        writer.close()
