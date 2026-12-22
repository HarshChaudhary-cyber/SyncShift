from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class CourseCreate(BaseModel):
    code: str = Field(..., json_schema_extra={"example": "CS101"}, max_length=32)
    name: str = Field(..., json_schema_extra={"example": "Introduction to Computer Science"}, max_length=255)
    color: str = Field(default="#2563eb", json_schema_extra={"example": "#2563eb"}, max_length=32)


class CourseUpdate(BaseModel):
    code: Optional[str] = Field(None, max_length=32)
    name: Optional[str] = Field(None, max_length=255)
    color: Optional[str] = Field(None, max_length=32)


class CourseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    name: str
    color: str
