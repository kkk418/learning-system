from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    spark_app_id: str
    spark_api_key: str
    spark_api_secret: str
    spark_domain: str = "generalv3.5"
    chroma_path: str = "./data/chroma"

    class Config:
        env_file = ".env"

settings = Settings()
