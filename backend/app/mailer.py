import logging
import smtplib
from email.message import EmailMessage

from .config import get_settings

logger = logging.getLogger("uvicorn.error")

RESET_TEXT = {
    "ru": (
        "Восстановление пароля",
        "Чтобы задать новый пароль, откройте ссылку (она действует 1 час):\n\n{link}\n\n"
        "Если вы не запрашивали восстановление, просто проигнорируйте это письмо.",
    ),
    "en": (
        "Password reset",
        "To set a new password, open this link (valid for 1 hour):\n\n{link}\n\n"
        "If you did not request a reset, you can ignore this email.",
    ),
    "tk": (
        "Açarsözi dikeltmek",
        "Täze açarsöz bellemek üçin bu salgyny aç (1 sagat işleýär):\n\n{link}\n\n"
        "Eger sen dikeltmegi soramadyk bolsaň, bu haty äsgermezlik et.",
    ),
}


def send_reset_email(email: str, token: str, language: str) -> None:
    settings = get_settings()
    link = f"{settings.frontend_url.rstrip('/')}/reset-password?token={token}"
    subject, body = RESET_TEXT[language]

    if not settings.smtp_host:
        # Без почтового сервера ссылка видна только владельцу сервера в журнале.
        logger.warning("SMTP is not configured. Password reset link for %s: %s", email, link)
        return

    message = EmailMessage()
    message["Subject"] = f"Hünär: {subject}"
    message["From"] = settings.smtp_from or settings.smtp_user or ""
    message["To"] = email
    message.set_content(body.format(link=link))
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20) as server:
            server.starttls()
            if settings.smtp_user:
                server.login(settings.smtp_user, settings.smtp_password or "")
            server.send_message(message)
    except (OSError, smtplib.SMTPException) as error:
        # Ссылку в журнал не пишем: это действующий секрет.
        logger.error("Could not send password reset email: %s", type(error).__name__)
