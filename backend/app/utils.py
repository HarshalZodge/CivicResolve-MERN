import os
import uuid
from fastapi import UploadFile, HTTPException, status
from app.config import settings

def validate_and_save_upload(file: UploadFile) -> str:
    """
    Validates file MIME type and size (< 5MB), saves to settings.UPLOAD_DIR,
    and returns relative public file URL path.
    """
    if not file or not file.filename:
        raise HTTPException(status_code=400, detail="No file provided")

    # Content type check
    content_type = file.content_type.lower() if file.content_type else ""
    if content_type not in settings.ALLOWED_IMAGE_TYPES:
        ext = os.path.splitext(file.filename)[1].lower()
        if ext not in [".jpg", ".jpeg", ".png"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid file type '{content_type}'. Only JPG and PNG image uploads are permitted."
            )

    # Read file content to check size
    file.file.seek(0, 2)
    file_size = file.file.tell()
    file.file.seek(0)

    if file_size > settings.MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File size ({file_size / (1024*1024):.2f}MB) exceeds maximum permitted threshold of 5MB."
        )

    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    ext = os.path.splitext(file.filename)[1] or ".jpg"
    filename = f"{uuid.uuid4().hex}{ext}"
    filepath = os.path.join(settings.UPLOAD_DIR, filename)

    with open(filepath, "wb") as buffer:
        buffer.write(file.file.read())

    return f"/uploads/{filename}"
